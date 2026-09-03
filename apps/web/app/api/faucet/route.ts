import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  expireStaleFaucetRequests,
  faucetHistory,
  faucetIpCount,
  getFaucetRequests,
  insertFaucetRequests,
} from '@ssc/shared/db/queries/faucet';
import { FAUCET_STALE_MS, FAUCET_WINDOW_MS, planFaucetGrants } from '@ssc/shared/faucet/policy';
import { jsonError, parseBody, parseQuery, withErrors } from '../../../lib/api-helpers.ts';
import { getViewer, type Viewer } from '../../../lib/auth.ts';
import { getDb } from '../../../lib/db.ts';
import { getJobQueue } from '../../../lib/queue.ts';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ address: z.string().min(32).max(44).optional() });
const querySchema = z.object({
  ids: z
    .string()
    .transform((s) => s.split(',').map(Number))
    .pipe(z.array(z.number().int().positive()).min(1).max(20)),
});

/** IP nur gehasht speichern — Rate-Limit-Grundlage, keine Klartext-Adressen in der DB. */
const ipHashOf = (request: Request): string | null => {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip');
  return ip ? createHash('sha256').update(ip).digest('hex').slice(0, 32) : null;
};

const pickWallet = (viewer: Viewer, requested?: string) => {
  const solana = viewer.wallets.filter((w) => w.chainType === 'solana');
  if (requested) return solana.find((w) => w.address === requested) ?? null;
  return solana.find((w) => w.embedded) ?? solana[0] ?? null;
};

/** Devnet-Faucet (E4/E5): 10.000 Test-USDC je Klick, einmalig 0,25 SOL — der Worker führt aus. */
export const POST = withErrors(async (request) => {
  const viewer = await getViewer(request);
  if (!viewer) return jsonError(401, 'Not signed in');
  const body = await parseBody(request, bodySchema);
  if (!body.ok) return body.response;
  const wallet = pickWallet(viewer, body.data.address);
  if (!wallet) return jsonError(403, 'No Solana wallet on this account');

  const db = getDb();
  const now = new Date();
  // Verwaiste Anfragen (kein Worker) freigeben, BEVOR die Historie das Limit bestimmt —
  // sonst blockiert eine nie ausgeführte SOL-Zeile den Grant für immer.
  const expired = await expireStaleFaucetRequests(db, new Date(now.getTime() - FAUCET_STALE_MS));
  if (expired > 0) console.warn(`[faucet] ${expired} wartende Anfragen abgelaufen — läuft der Worker?`);
  // Ohne angeschlossenen Worker ehrlich ablehnen statt „pending" ohne Ende.
  const queue = getJobQueue();
  if ((await queue.getWorkersCount()) === 0) {
    return jsonError(503, 'Faucet worker is offline — try again in a minute');
  }

  const since = new Date(now.getTime() - FAUCET_WINDOW_MS);
  const ipHash = ipHashOf(request);
  const [history, ipCount] = await Promise.all([
    faucetHistory(db, wallet.address, since),
    ipHash ? faucetIpCount(db, ipHash, since) : Promise.resolve(0),
  ]);
  const decision = planFaucetGrants({ walletHistory: history, ipRequestsInWindow: ipCount, now });
  if (!decision.ok) return jsonError(429, decision.reason);

  const ids = await insertFaucetRequests(
    db,
    decision.grants.map((g) => ({ wallet: wallet.address, ipHash, kind: g.kind, amount: g.amount })),
  );
  // Sechs Versuche mit Backoff (5 s … 80 s, zusammen > 120 s): RPC-Aussetzer kosten keinen
  // Grant, und eine gesendete, noch unbestätigte Signatur bekommt Zeit zu landen, bevor der
  // Job neu sendet (worker faucet/retry.ts). Bestätigte Zeilen überspringt der Job.
  await queue.add(
    'faucet',
    { ids },
    { attempts: 6, backoff: { type: 'exponential', delay: 5_000 }, removeOnComplete: true, removeOnFail: 50 },
  );
  return Response.json({ ids, wallet: wallet.address, grants: decision.grants });
});

/** Status der eigenen Faucet-Anfragen (Polling nach dem Klick). */
export const GET = withErrors(async (request) => {
  const viewer = await getViewer(request);
  if (!viewer) return jsonError(401, 'Not signed in');
  const q = parseQuery(request, querySchema);
  if (!q.ok) return q.response;
  const mine = new Set(viewer.wallets.map((w) => w.address));
  const rows = await getFaucetRequests(getDb(), q.data.ids);
  return Response.json({
    requests: rows
      .filter((r) => mine.has(r.wallet))
      .map((r) => ({
        id: r.id,
        kind: r.kind,
        amount: Number(r.amount),
        status: r.status,
        signature: r.signature,
        error: r.error,
      })),
  });
});
