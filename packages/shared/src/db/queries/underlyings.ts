import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import type { Db } from '../client.ts';
import { accessRoute, issuer, token, tokenLatest, underlying } from '../schema.ts';

export interface ListUnderlyingsFilter {
  q?: string;
  category?: 'spot' | 'leveraged' | 'pre_ipo';
  tradability?: 'liquid' | 'illiquid' | 'issuer_only' | 'dead';
  comparable?: boolean; // >= 2 Emittenten
  limit?: number;
  offset?: number;
}

/** Übersicht: alle Underlyings mit Filtern (Suche via pg_trgm/ILIKE). */
export const listUnderlyings = async (db: Db, f: ListUnderlyingsFilter) => {
  const conditions = [eq(underlying.isActive, true)];
  if (f.q) {
    const pattern = `%${f.q}%`;
    conditions.push(
      sql`(${underlying.ticker} ILIKE ${pattern} OR ${underlying.name} ILIKE ${pattern})`,
    );
  }
  if (f.comparable) conditions.push(gte(underlying.issuerCount, 2));
  if (f.category) {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM ${token} WHERE ${token.underlyingId} = ${underlying.id}
          AND ${token.category} = ${f.category} AND ${token.isActive} AND ${token.mappingConfirmed})`,
    );
  }
  if (f.tradability) {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM ${token} WHERE ${token.underlyingId} = ${underlying.id}
          AND ${token.tradability} = ${f.tradability} AND ${token.isActive} AND ${token.mappingConfirmed})`,
    );
  }
  return db
    .select()
    .from(underlying)
    .where(and(...conditions))
    .orderBy(desc(underlying.issuerCount), asc(underlying.ticker))
    .limit(Math.min(f.limit ?? 100, 500))
    .offset(f.offset ?? 0);
};

/** Bestätigte, aktive Token (inkl. Emittent + Ist-Zustand) je Underlying. */
export const tokensForUnderlyings = async (db: Db, underlyingIds: number[]) => {
  if (underlyingIds.length === 0) return [];
  return db
    .select({ token, issuer, latest: tokenLatest })
    .from(token)
    .innerJoin(issuer, eq(token.issuerId, issuer.id))
    .leftJoin(tokenLatest, eq(tokenLatest.tokenId, token.id))
    .where(
      and(
        inArray(token.underlyingId, underlyingIds),
        eq(token.isActive, true),
        eq(token.mappingConfirmed, true),
      ),
    )
    .orderBy(asc(token.symbol));
};

export const getUnderlyingByTicker = async (db: Db, ticker: string) => {
  const rows = await db
    .select()
    .from(underlying)
    .where(and(eq(underlying.isActive, true), sql`upper(${underlying.ticker}) = upper(${ticker})`))
    .limit(1);
  return rows[0] ?? null;
};

export const accessRoutesForTokens = async (db: Db, tokenIds: number[]) => {
  if (tokenIds.length === 0) return [];
  return db.select().from(accessRoute).where(inArray(accessRoute.tokenId, tokenIds));
};
