// Aggregate für Titelzeile + Statstrip — ein Roundtrip (Neon Scale-to-Zero).

import { sql } from 'drizzle-orm';
import type { Db } from '@ssc/shared/db/client';
import { token, tokenLatest, underlying } from '@ssc/shared/db/schema';

export interface OverviewStats {
  underlyings: number; // aktive Underlyings
  comparable: number; // davon issuer_count >= 2
  tokens: number; // aktive, bestätigte Token
  liquidTokens: number; // Ampel liquid
  volume24hUsd: string | null; // Summe aus token_latest (numeric-String; null = keine Daten)
  withReference: number; // Token mit fair_value (Live-Referenz)
}

export const loadOverviewStats = async (db: Db): Promise<OverviewStats> => {
  const activeToken = sql`${token.isActive} AND ${token.mappingConfirmed}`;
  const result = await db.execute(sql`
    SELECT
      (SELECT count(*) FROM ${underlying} WHERE ${underlying.isActive}) AS underlyings,
      (SELECT count(*) FROM ${underlying}
        WHERE ${underlying.isActive} AND ${underlying.issuerCount} >= 2) AS comparable,
      (SELECT count(*) FROM ${token} WHERE ${activeToken}) AS tokens,
      (SELECT count(*) FROM ${token}
        WHERE ${activeToken} AND ${token.tradability} = ${'liquid'}) AS liquid_tokens,
      (SELECT sum(${tokenLatest.volume24hUsd}) FROM ${tokenLatest}
        JOIN ${token} ON ${token.id} = ${tokenLatest.tokenId} WHERE ${activeToken}) AS volume_24h_usd,
      (SELECT count(*) FROM ${tokenLatest}
        JOIN ${token} ON ${token.id} = ${tokenLatest.tokenId}
        WHERE ${activeToken} AND ${tokenLatest.fairValue} IS NOT NULL) AS with_reference
  `);
  const row = (result.rows[0] ?? {}) as Record<string, unknown>;
  const count = (v: unknown): number => (v == null ? 0 : Number(v));
  return {
    underlyings: count(row.underlyings),
    comparable: count(row.comparable),
    tokens: count(row.tokens),
    liquidTokens: count(row.liquid_tokens),
    volume24hUsd: row.volume_24h_usd == null ? null : String(row.volume_24h_usd),
    withReference: count(row.with_reference),
  };
};
