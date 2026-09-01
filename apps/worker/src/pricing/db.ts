// App-interne Queries, die shared (read-only) nicht anbietet.
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import type { Db } from '@ssc/shared/db/client';
import { token, tokenLatest } from '@ssc/shared/db/schema';

export type TokenRow = typeof token.$inferSelect;

/** Top-N aktive Token nach traders_24h (token_latest) — Quotes + Multiplikator. */
export const topTokensByTraders = async (db: Db, n: number): Promise<TokenRow[]> => {
  const rows = await db
    .select({ token })
    .from(token)
    .innerJoin(tokenLatest, eq(tokenLatest.tokenId, token.id))
    .where(
      and(
        eq(token.isActive, true),
        eq(token.mappingConfirmed, true),
        isNotNull(tokenLatest.traders24h),
      ),
    )
    .orderBy(desc(tokenLatest.traders24h))
    .limit(n);
  return rows.map((r) => r.token);
};
