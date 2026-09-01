import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../client.ts';
import { issuer, sharesMultiplierHistory, token, tokenLatest, underlying } from '../schema.ts';

export const getTokenByMint = async (db: Db, mint: string) => {
  const rows = await db
    .select({ token, issuer, underlying, latest: tokenLatest })
    .from(token)
    .innerJoin(issuer, eq(token.issuerId, issuer.id))
    .leftJoin(underlying, eq(token.underlyingId, underlying.id))
    .leftJoin(tokenLatest, eq(tokenLatest.tokenId, token.id))
    .where(eq(token.mint, mint))
    .limit(1);
  return rows[0] ?? null;
};

/** Multiplikator-Verlauf (für den Hinweis "wie viele Aktien je Token"). */
export const getMultiplierHistory = (db: Db, tokenId: number) =>
  db
    .select()
    .from(sharesMultiplierHistory)
    .where(eq(sharesMultiplierHistory.tokenId, tokenId))
    .orderBy(asc(sharesMultiplierHistory.changedAt));

/** Aktive Token mit bestätigtem Mapping (Scheduler-/Job-Grundmenge). */
export const listActiveTokens = (db: Db) =>
  db
    .select()
    .from(token)
    .where(and(eq(token.isActive, true), eq(token.mappingConfirmed, true)));
