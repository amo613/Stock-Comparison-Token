import { desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../client.ts';
import { discoveryCandidate, token, underlying } from '../schema.ts';

export const listCandidates = (db: Db, status = 'pending_review') =>
  db
    .select()
    .from(discoveryCandidate)
    .where(eq(discoveryCandidate.status, status))
    .orderBy(desc(discoveryCandidate.lastCheckedAt));

export interface MapCandidateInput {
  mint: string;
  underlyingId: number;
  issuerId: number;
  category: 'spot' | 'leveraged' | 'pre_ipo';
  symbol?: string;
  name?: string;
  decimals?: number;
}

/**
 * Admin-Sichtung: Kandidat manuell zuordnen. Kein Transaktions-Wrapper
 * (neon-http) — jede Anweisung ist idempotent, Reihenfolge unkritisch.
 */
export const mapCandidate = async (db: Db, input: MapCandidateInput) => {
  await db
    .insert(token)
    .values({
      mint: input.mint,
      underlyingId: input.underlyingId,
      issuerId: input.issuerId,
      category: input.category,
      symbol: input.symbol,
      name: input.name,
      decimals: input.decimals ?? 0,
      mappingConfirmed: true,
      mappingSource: 'manual',
    })
    .onConflictDoUpdate({
      target: token.mint,
      set: {
        underlyingId: input.underlyingId,
        issuerId: input.issuerId,
        category: input.category,
        mappingConfirmed: true,
        mappingSource: 'manual',
      },
    });
  await db
    .update(discoveryCandidate)
    .set({ status: 'mapped', lastCheckedAt: new Date() })
    .where(eq(discoveryCandidate.mint, input.mint));
  // issuer_count des Underlyings sofort nachziehen (Discovery pflegt es sonst)
  await db
    .update(underlying)
    .set({
      issuerCount: sql`(SELECT count(DISTINCT ${token.issuerId})::smallint FROM ${token}
        WHERE ${token.underlyingId} = ${input.underlyingId} AND ${token.isActive} AND ${token.mappingConfirmed})`,
    })
    .where(eq(underlying.id, input.underlyingId));
};
