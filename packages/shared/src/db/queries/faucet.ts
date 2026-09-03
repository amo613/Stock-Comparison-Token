// Faucet-Historie (faucet_request): Rate-Limit-Grundlage für die Web-Route,
// Arbeitsliste für den Worker.
import { and, desc, eq, gte, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { Db } from '../client.ts';
import { faucetRequest } from '../schema.ts';
import type { FaucetHistoryRow, FaucetKind } from '../../faucet/policy.ts';

export interface FaucetRequestRow {
  id: number;
  ts: Date;
  wallet: string;
  kind: string;
  amount: string;
  status: string;
  signature: string | null;
  sentAt: Date | null;
  error: string | null;
}

/** Alle Zeilen des Wallets seit `since` PLUS jede bestätigte/wartende SOL-Zeile (einmalig je Wallet). */
export const faucetHistory = async (db: Db, wallet: string, since: Date): Promise<FaucetHistoryRow[]> => {
  const rows = await db
    .select({ kind: faucetRequest.kind, status: faucetRequest.status, ts: faucetRequest.ts })
    .from(faucetRequest)
    .where(
      and(
        eq(faucetRequest.wallet, wallet),
        or(gte(faucetRequest.ts, since), eq(faucetRequest.kind, 'sol')),
      ),
    );
  return rows.map((r) => ({ kind: r.kind as FaucetKind, status: r.status, ts: r.ts }));
};

/** Nicht fehlgeschlagene USDC-Anfragen dieser IP im Fenster. */
export const faucetIpCount = async (db: Db, ipHash: string, since: Date): Promise<number> => {
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(faucetRequest)
    .where(
      and(
        eq(faucetRequest.ipHash, ipHash),
        eq(faucetRequest.kind, 'usdc'),
        gte(faucetRequest.ts, since),
        sql`${faucetRequest.status} <> 'failed'`,
      ),
    );
  return rows[0]?.n ?? 0;
};

export const insertFaucetRequests = async (
  db: Db,
  rows: { wallet: string; ipHash: string | null; kind: FaucetKind; amount: number }[],
): Promise<number[]> => {
  const inserted = await db
    .insert(faucetRequest)
    .values(rows.map((r) => ({ ...r, amount: String(r.amount) })))
    .returning({ id: faucetRequest.id });
  return inserted.map((r) => r.id);
};

export const getFaucetRequests = async (db: Db, ids: number[]): Promise<FaucetRequestRow[]> => {
  if (ids.length === 0) return [];
  const rows = await db
    .select({
      id: faucetRequest.id,
      ts: faucetRequest.ts,
      wallet: faucetRequest.wallet,
      kind: faucetRequest.kind,
      amount: faucetRequest.amount,
      status: faucetRequest.status,
      signature: faucetRequest.signature,
      sentAt: faucetRequest.sentAt,
      error: faucetRequest.error,
    })
    .from(faucetRequest)
    .where(inArray(faucetRequest.id, ids))
    .orderBy(desc(faucetRequest.id));
  return rows;
};

/**
 * Nie gesendete, wartende Zeilen älter als `olderThan` als fehlgeschlagen abschließen
 * (kein Worker hat sie abgeholt). Zeilen MIT Signatur bleiben dem Worker überlassen —
 * ihre Transaktion kann gelandet sein, ein Ablauf hier wäre eine doppelte Auszahlung.
 */
export const expireStaleFaucetRequests = async (db: Db, olderThan: Date): Promise<number> => {
  const rows = await db
    .update(faucetRequest)
    .set({ status: 'failed', error: 'expired — no worker picked this request up', doneAt: new Date() })
    .where(and(eq(faucetRequest.status, 'queued'), isNull(faucetRequest.signature), lt(faucetRequest.ts, olderThan)))
    .returning({ id: faucetRequest.id });
  return rows.length;
};

/** Signatur VOR dem Senden festhalten — ein Retry prüft dann den Chain-Status statt erneut zu zahlen. */
export const markFaucetSent = async (db: Db, id: number, signature: string) => {
  await db
    .update(faucetRequest)
    .set({ signature, sentAt: new Date(), error: null })
    .where(eq(faucetRequest.id, id));
};

export const markFaucetRequest = async (
  db: Db,
  id: number,
  result: { status: 'confirmed' | 'failed'; signature?: string; error?: string },
) => {
  await db
    .update(faucetRequest)
    .set({
      status: result.status,
      signature: result.signature ?? null,
      error: result.error ?? null,
      doneAt: new Date(),
    })
    .where(eq(faucetRequest.id, id));
};
