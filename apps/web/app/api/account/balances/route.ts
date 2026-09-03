import { z } from 'zod';
import { env, solanaDevnetRpcUrl } from '@ssc/shared/env';
import { jsonError, withErrors } from '../../../../lib/api-helpers.ts';
import { getViewer } from '../../../../lib/auth.ts';
import { getRedis } from '../../../../lib/redis.ts';

export const dynamic = 'force-dynamic';

const LAMPORTS_PER_SOL = 1e9;
const CACHE_TTL_S = 10;
const RPC_TIMEOUT_MS = 8_000;

const balanceResponse = z.object({
  result: z.object({ value: z.number().int().nonnegative() }).optional(),
  error: z.object({ message: z.string() }).optional(),
});

const tokenAccountsResponse = z.object({
  result: z
    .object({
      value: z.array(
        z.object({
          account: z.object({
            data: z.object({
              parsed: z.object({
                info: z.object({ tokenAmount: z.object({ uiAmount: z.number().nullable() }) }),
              }),
            }),
          }),
        }),
      ),
    })
    .optional(),
  error: z.object({ message: z.string() }).optional(),
});

const rpc = async (method: string, params: unknown[]): Promise<unknown> => {
  const res = await fetch(solanaDevnetRpcUrl(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    // Ein hängender Devnet-RPC darf die Route nicht blockieren.
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Devnet RPC responded ${res.status}`);
  return res.json();
};

/** Cache je Wallet ist Komfort, nie Pflicht (Redis-Ausfall ⇒ direkt RPC). */
const cached = async <T>(key: string, load: () => Promise<T>): Promise<T> => {
  const redis = getRedis();
  const hit = await redis.get(key).catch(() => null);
  if (hit != null) return JSON.parse(hit) as T;
  const value = await load();
  await redis.set(key, JSON.stringify(value), 'EX', CACHE_TTL_S).catch(() => undefined);
  return value;
};

const solBalance = (address: string) =>
  cached(`balance:devnet:sol:${address}`, async () => {
    const parsed = balanceResponse.parse(await rpc('getBalance', [address]));
    if (parsed.error) throw new Error(`Devnet RPC: ${parsed.error.message}`);
    if (!parsed.result) throw new Error('Devnet RPC: response without result');
    return parsed.result.value / LAMPORTS_PER_SOL;
  });

/** Test-USDC (E5): Summe aller Token-Konten des Wallets für den Mint; null ohne konfigurierten Mint. */
const usdcBalance = (address: string): Promise<number | null> =>
  cached(`balance:devnet:usdc:${address}`, async () => {
    const mint = env.TEST_USDC_MINT;
    if (!mint) return null;
    const parsed = tokenAccountsResponse.parse(
      await rpc('getTokenAccountsByOwner', [address, { mint }, { encoding: 'jsonParsed' }]),
    );
    if (parsed.error) throw new Error(`Devnet RPC: ${parsed.error.message}`);
    if (!parsed.result) throw new Error('Devnet RPC: response without result');
    return parsed.result.value.reduce((sum, a) => sum + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
  });

/**
 * Salden der Solana-Wallets des angemeldeten Nutzers. Die Wallets kommen aus
 * dem verifizierten Identity-Token (Header oder Cookie), nicht aus dem Client.
 */
export const GET = withErrors(async (request) => {
  const viewer = await getViewer(request);
  if (!viewer) return jsonError(401, 'Not signed in');

  const solana = viewer.wallets.filter((w) => w.chainType === 'solana');
  const wallets = await Promise.all(
    solana.map(async (w) => {
      const [sol, usdc] = await Promise.all([solBalance(w.address), usdcBalance(w.address)]);
      return { address: w.address, embedded: w.embedded, sol, usdc };
    }),
  );
  return Response.json({ wallets, usdcMint: env.TEST_USDC_MINT ?? null, ts: new Date().toISOString() });
});
