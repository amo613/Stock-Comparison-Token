// Perp-Märkte + Index-Ticks (PERP-CONCEPT.md V1): Reads für Web/Worker,
// Writes für die Off-Chain-Index-Engine. Source of Truth wird ab H1 die Chain;
// diese Tabellen sind Registry + Historie ("öffentlich herleitbar", P6).
import { and, asc, between, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../client.ts';
import { perpIndexPoint, perpMarket, token, tokenLatest, underlying } from '../schema.ts';
import { bounded } from './writes.ts';

export interface PerpMarketToken {
  id: number;
  mint: string;
  symbol: string | null;
  decimals: number;
  sharesMultiplier: number;
  tradability: (typeof token.$inferSelect)['tradability'];
  /** roher Preis aus token_latest (dimensioniert die Sell-Seite); null wenn unbekannt */
  price: number | null;
}

export interface PerpMarketRow {
  id: number;
  symbol: string;
  marketType: (typeof perpMarket.$inferSelect)['marketType'];
  underlyingId: number;
  ticker: string;
  status: (typeof perpMarket.$inferSelect)['status'];
  maxLeverageOpenX10: number;
  maxLeverageClosedX10: number;
  /** M2: der gehandelte Wrapper; M1/M3: null */
  token: PerpMarketToken | null;
}

/** Märkte mit laufendem Index: active + reduce_only (Closes brauchen ihn, Kapitel 1 §6.4). */
export const listActivePerpMarkets = async (db: Db): Promise<PerpMarketRow[]> => {
  const rows = await db
    .select({
      id: perpMarket.id,
      symbol: perpMarket.symbol,
      marketType: perpMarket.marketType,
      underlyingId: perpMarket.underlyingId,
      status: perpMarket.status,
      maxLeverageOpenX10: perpMarket.maxLeverageOpenX10,
      maxLeverageClosedX10: perpMarket.maxLeverageClosedX10,
      ticker: underlying.ticker,
      tokenId: token.id,
      tokenMint: token.mint,
      tokenSymbol: token.symbol,
      tokenDecimals: token.decimals,
      tokenMultiplier: token.sharesMultiplier,
      tokenTradability: token.tradability,
      tokenPrice: tokenLatest.price,
    })
    .from(perpMarket)
    .innerJoin(underlying, eq(perpMarket.underlyingId, underlying.id))
    .leftJoin(token, eq(perpMarket.tokenId, token.id))
    .leftJoin(tokenLatest, eq(tokenLatest.tokenId, token.id))
    .where(inArray(perpMarket.status, ['active', 'reduce_only']))
    .orderBy(asc(perpMarket.id));
  return rows.map((r) => ({
    id: r.id,
    symbol: r.symbol,
    marketType: r.marketType,
    underlyingId: r.underlyingId,
    ticker: r.ticker,
    status: r.status,
    maxLeverageOpenX10: r.maxLeverageOpenX10,
    maxLeverageClosedX10: r.maxLeverageClosedX10,
    token:
      r.tokenId == null ||
      r.tokenMint == null ||
      r.tokenDecimals == null ||
      r.tokenMultiplier == null ||
      r.tokenTradability == null
        ? null
        : {
            id: r.tokenId,
            mint: r.tokenMint,
            symbol: r.tokenSymbol,
            decimals: r.tokenDecimals,
            sharesMultiplier: Number(r.tokenMultiplier),
            tradability: r.tokenTradability,
            price: r.tokenPrice == null ? null : Number(r.tokenPrice),
          },
  }));
};

const MAX_INDEX = 1e13; // numeric(20,6)

export interface PerpIndexPointInsert {
  marketId: number;
  ts: Date;
  index: number;
  conf: number | null;
  phase: string;
  quality: number;
  leverageMaxX10: number;
  inputs: unknown;
}

/** index ist NOT NULL: NaN/∞/Ausreißer über der Spalten-Decke fliegen ganz raus (nie kappen). */
export const insertPerpIndexPoints = async (db: Db, rows: PerpIndexPointInsert[]) => {
  const clean = rows.flatMap((r) => {
    const index = bounded(r.index, MAX_INDEX);
    return index == null
      ? []
      : [
          {
            marketId: r.marketId,
            ts: r.ts,
            index,
            conf: bounded(r.conf, MAX_INDEX),
            phase: r.phase,
            quality: r.quality,
            leverageMaxX10: r.leverageMaxX10,
            inputs: r.inputs ?? null,
          },
        ];
  });
  if (clean.length === 0) return;
  await db.insert(perpIndexPoint).values(clean).onConflictDoNothing();
};

export interface PerpIndexHistoryPoint {
  ts: Date;
  index: number;
  conf: number | null;
  phase: string;
  quality: number;
  /** nur mit withInputs — die Eingangsdaten des Ticks (P6) */
  inputs?: unknown;
}

export const getPerpIndexHistory = async (
  db: Db,
  marketId: number,
  from: Date,
  to: Date,
  withInputs = false,
): Promise<PerpIndexHistoryPoint[]> => {
  const cols = {
    ts: perpIndexPoint.ts,
    index: perpIndexPoint.index,
    conf: perpIndexPoint.conf,
    phase: perpIndexPoint.phase,
    quality: perpIndexPoint.quality,
  };
  const where = and(eq(perpIndexPoint.marketId, marketId), between(perpIndexPoint.ts, from, to));
  const toPoint = (r: {
    ts: Date;
    index: string;
    conf: string | null;
    phase: string;
    quality: number;
    inputs?: unknown;
  }): PerpIndexHistoryPoint => ({
    ts: r.ts,
    index: Number(r.index),
    conf: r.conf == null ? null : Number(r.conf),
    phase: r.phase,
    quality: r.quality,
    ...(withInputs ? { inputs: r.inputs ?? null } : {}),
  });
  const rows = withInputs
    ? await db
        .select({ ...cols, inputs: perpIndexPoint.inputs })
        .from(perpIndexPoint)
        .where(where)
        .orderBy(asc(perpIndexPoint.ts))
    : await db.select(cols).from(perpIndexPoint).where(where).orderBy(asc(perpIndexPoint.ts));
  return rows.map(toPoint);
};

export const getLatestPerpIndex = async (db: Db, marketId: number) => {
  const rows = await db
    .select()
    .from(perpIndexPoint)
    .where(eq(perpIndexPoint.marketId, marketId))
    .orderBy(desc(perpIndexPoint.ts))
    .limit(1);
  const r = rows[0];
  return r
    ? {
        ts: r.ts,
        index: Number(r.index),
        conf: r.conf == null ? null : Number(r.conf),
        phase: r.phase,
        quality: r.quality,
        leverageMaxX10: r.leverageMaxX10,
        inputs: r.inputs,
      }
    : null;
};
