// Perp-Märkte + letzter Index je Markt: zuerst Redis (perpIndexKey, schreibt
// der Index-Publisher), sonst letzte perp_index_point-Zeile, sonst ehrlich
// null — nie 0 erfinden. Genutzt von /api/perp/markets und /methodology.
import { asc, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '@ssc/shared/db/client';
import { perpIndexPoint, perpMarket, token, underlying } from '@ssc/shared/db/schema';
import { perpIndexKey } from '@ssc/shared/redis';
import type { getRedis } from '../../lib/redis.ts';

/** Redis-Lesen für die Marktliste ist Beschleuniger, nicht Pflicht — nach
 *  dieser Frist gilt der DB-Fallback (kein hängender Request). */
const REDIS_TIMEOUT_MS = 1500;
import { parsePerpIndexMessage } from './message.ts';
import { qualityFlags } from './quality.ts';

type RedisClient = ReturnType<typeof getRedis>;
type Market = typeof perpMarket.$inferSelect;

export interface PerpMarketRow {
  id: number;
  symbol: string;
  marketType: Market['marketType'];
  status: Market['status'];
  underlying: { ticker: string; name: string };
  /** M2: der gehandelte Wrapper; M1/M3: null */
  tokenSymbol: string | null;
  maxLeverageOpenX10: number;
  maxLeverageClosedX10: number;
  // Letzter Index — alles null, solange kein Tick existiert.
  index: number | null;
  conf: number | null;
  phase: string | null;
  quality: number | null;
  qualityFlags: string[];
  leverageMaxX10: number | null;
  ts: string | null;
  indexSource: 'redis' | 'db' | null;
}

const NO_INDEX = {
  index: null,
  conf: null,
  phase: null,
  quality: null,
  qualityFlags: [] as string[],
  leverageMaxX10: null,
  ts: null,
  indexSource: null,
} as const;

export const listPerpMarkets = async (db: Db, redis: RedisClient): Promise<PerpMarketRow[]> => {
  const markets = await db
    .select({
      market: perpMarket,
      underlying: { ticker: underlying.ticker, name: underlying.name },
      tokenSymbol: token.symbol,
    })
    .from(perpMarket)
    .innerJoin(underlying, eq(perpMarket.underlyingId, underlying.id))
    .leftJoin(token, eq(perpMarket.tokenId, token.id))
    .orderBy(asc(perpMarket.id));
  if (markets.length === 0) return [];

  // 1) Redis: EIN MGET für alle Märkte; kaputter/fehlender Wert => DB-Fallback.
  //    Redis-Ausfall (Exception ODER Hänger — ioredis läuft mit
  //    maxRetriesPerRequest: null) darf die Route nicht killen: dann gilt
  //    für ALLE Märkte der DB-Fallback.
  const mget = redis
    .mget(...markets.map((m) => perpIndexKey(m.market.id)))
    .catch((err: unknown) => {
      console.warn('[perp/markets] redis nicht erreichbar, DB-Fallback:', err);
      return null;
    });
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), REDIS_TIMEOUT_MS));
  const raw = (await Promise.race([mget, timeout])) ?? markets.map(() => null);
  const fromRedis = new Map(
    markets.flatMap((m, i) => {
      const msg = parsePerpIndexMessage(raw[i] ?? null);
      return msg ? [[m.market.id, msg] as const] : [];
    }),
  );

  // 2) DB nur für die Lücken: letzte Zeile je Markt (DISTINCT ON läuft über den PK-Index).
  const missing = markets.map((m) => m.market.id).filter((id) => !fromRedis.has(id));
  const rows =
    missing.length === 0
      ? []
      : await db
          .selectDistinctOn([perpIndexPoint.marketId], {
            marketId: perpIndexPoint.marketId,
            ts: perpIndexPoint.ts,
            index: perpIndexPoint.index,
            conf: perpIndexPoint.conf,
            phase: perpIndexPoint.phase,
            quality: perpIndexPoint.quality,
            leverageMaxX10: perpIndexPoint.leverageMaxX10,
          })
          .from(perpIndexPoint)
          .where(inArray(perpIndexPoint.marketId, missing))
          .orderBy(asc(perpIndexPoint.marketId), desc(perpIndexPoint.ts));
  const fromDb = new Map(rows.map((r) => [r.marketId, r] as const));

  return markets.map(({ market: m, underlying: u, tokenSymbol }) => {
    const base = {
      id: m.id,
      symbol: m.symbol,
      marketType: m.marketType,
      status: m.status,
      underlying: u,
      tokenSymbol,
      maxLeverageOpenX10: m.maxLeverageOpenX10,
      maxLeverageClosedX10: m.maxLeverageClosedX10,
    };
    const live = fromRedis.get(m.id);
    if (live) {
      return {
        ...base,
        index: live.index,
        conf: live.conf,
        phase: live.phase,
        quality: live.quality,
        qualityFlags: qualityFlags(live.quality),
        leverageMaxX10: live.leverageMaxX10,
        ts: live.ts,
        indexSource: 'redis',
      };
    }
    const last = fromDb.get(m.id);
    if (last) {
      return {
        ...base,
        index: Number(last.index),
        conf: last.conf == null ? null : Number(last.conf),
        phase: last.phase,
        quality: last.quality,
        qualityFlags: qualityFlags(last.quality),
        leverageMaxX10: last.leverageMaxX10,
        ts: last.ts.toISOString(),
        indexSource: 'db',
      };
    }
    return { ...base, ...NO_INDEX };
  });
};
