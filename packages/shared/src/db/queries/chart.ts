import { and, asc, between, eq, inArray } from 'drizzle-orm';
import type { Db } from '../client.ts';
import {
  pricePoint,
  priceOhlc1h,
  priceOhlc1m,
  referencePrice,
  sharesMultiplierHistory,
  token,
} from '../schema.ts';

export type ChartInterval = 'raw' | '1m' | '1h';

export interface ChartPoint {
  ts: Date;
  price: number; // roh — Skalierung an der API-Oberfläche (multiplierAt)
}

export interface TokenSeries {
  tokenId: number;
  symbol: string | null;
  currentMultiplier: number;
  multiplierHistory: { changedAt: Date; multiplier: number }[];
  points: ChartPoint[];
}

const num = (v: string) => Number(v);

/** Chart-Daten je Underlying: eine Linie pro Wrapper + Referenzlinie. */
export const getChartSeries = async (
  db: Db,
  underlyingId: number,
  interval: ChartInterval,
  from: Date,
  to: Date,
): Promise<{
  tokens: TokenSeries[];
  reference: { ts: Date; price: number; isStale: boolean; source: string }[];
}> => {
  const tokens = await db
    .select({
      id: token.id,
      symbol: token.symbol,
      sharesMultiplier: token.sharesMultiplier,
    })
    .from(token)
    .where(
      and(
        eq(token.underlyingId, underlyingId),
        eq(token.isActive, true),
        eq(token.mappingConfirmed, true),
      ),
    );
  const tokenIds = tokens.map((t) => t.id);
  if (tokenIds.length === 0) return { tokens: [], reference: [] };

  const [history, reference, points] = await Promise.all([
    db
      .select()
      .from(sharesMultiplierHistory)
      .where(inArray(sharesMultiplierHistory.tokenId, tokenIds))
      .orderBy(asc(sharesMultiplierHistory.changedAt)),
    db
      .select({
        ts: referencePrice.ts,
        price: referencePrice.price,
        isStale: referencePrice.isStale,
        source: referencePrice.source,
      })
      .from(referencePrice)
      .where(and(eq(referencePrice.underlyingId, underlyingId), between(referencePrice.ts, from, to)))
      .orderBy(asc(referencePrice.ts)),
    interval === 'raw'
      ? db
          .select({ tokenId: pricePoint.tokenId, ts: pricePoint.ts, price: pricePoint.price })
          .from(pricePoint)
          .where(and(inArray(pricePoint.tokenId, tokenIds), between(pricePoint.ts, from, to)))
          .orderBy(asc(pricePoint.ts))
      : db
          .select({
            tokenId: (interval === '1m' ? priceOhlc1m : priceOhlc1h).tokenId,
            ts: (interval === '1m' ? priceOhlc1m : priceOhlc1h).bucket,
            price: (interval === '1m' ? priceOhlc1m : priceOhlc1h).close,
          })
          .from(interval === '1m' ? priceOhlc1m : priceOhlc1h)
          .where(
            and(
              inArray((interval === '1m' ? priceOhlc1m : priceOhlc1h).tokenId, tokenIds),
              between((interval === '1m' ? priceOhlc1m : priceOhlc1h).bucket, from, to),
            ),
          )
          .orderBy(asc((interval === '1m' ? priceOhlc1m : priceOhlc1h).bucket)),
  ]);

  const byToken = new Map<number, ChartPoint[]>(tokenIds.map((id) => [id, []]));
  for (const p of points) byToken.get(p.tokenId)?.push({ ts: p.ts, price: num(p.price) });

  const historyByToken = new Map<number, { changedAt: Date; multiplier: number }[]>();
  for (const h of history) {
    const list = historyByToken.get(h.tokenId) ?? [];
    list.push({ changedAt: h.changedAt, multiplier: num(h.sharesMultiplier) });
    historyByToken.set(h.tokenId, list);
  }

  return {
    tokens: tokens.map((t) => ({
      tokenId: t.id,
      symbol: t.symbol,
      currentMultiplier: num(t.sharesMultiplier),
      multiplierHistory: historyByToken.get(t.id) ?? [],
      points: byToken.get(t.id) ?? [],
    })),
    reference: reference.map((r) => ({
      ts: r.ts,
      price: num(r.price),
      isStale: r.isStale,
      source: r.source,
    })),
  };
};
