// Perp-Märkte + Index-Ticks (PERP-CONCEPT.md V1): Reads für Web/Worker,
// Writes für die Off-Chain-Index-Engine. Source of Truth wird ab H1 die Chain;
// diese Tabellen sind Registry + Historie ("öffentlich herleitbar", P6).
import { and, asc, between, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import type { Db } from '../client.ts';
import { perpFill, perpIndexPoint, perpMarket, perpVaultSnapshot, token, tokenLatest, underlying } from '../schema.ts';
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
export const listActivePerpMarkets = (db: Db): Promise<PerpMarketRow[]> => listPerpMarketRows(db, false);

/** Alle Märkte inkl. paused/settlement — für Positionslisten (eine Position darf nie verschwinden). */
export const listAllPerpMarkets = (db: Db): Promise<PerpMarketRow[]> => listPerpMarketRows(db, true);

const listPerpMarketRows = async (db: Db, all: boolean): Promise<PerpMarketRow[]> => {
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
    .where(all ? undefined : inArray(perpMarket.status, ['active', 'reduce_only']))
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

/** Handelbare Perp-Märkte eines Underlyings (Asset-Seite: Trade-Panel nur, wenn es einen gibt). */
export const perpMarketsForUnderlying = async (db: Db, underlyingId: number): Promise<PerpMarketRow[]> =>
  (await listActivePerpMarkets(db)).filter((m) => m.underlyingId === underlyingId);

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

// ---- Historie (perp_fill) -----------------------------------------------------

export type PerpFillKind = 'open' | 'close' | 'liquidate' | 'settle';

/** Beträge als exakte Dezimalstrings (e6ToDecimal) — numeric-Spalten, kein Float. */
export interface PerpFillInsert {
  signature: string;
  eventIndex: number;
  ts: Date;
  marketId: number;
  owner: string;
  side: number;
  kind: PerpFillKind;
  sizeUnits: string;
  price: string;
  feeUsd: string;
  pnlUsd: string | null;
  payoutUsd: string | null;
}

export const insertPerpFills = async (db: Db, rows: PerpFillInsert[]) => {
  if (rows.length === 0) return;
  await db.insert(perpFill).values(rows).onConflictDoNothing();
};

/** Welche dieser Signaturen sind schon verbucht (Nachlese: nur Fehlendes von der Chain holen). */
export const knownFillSignatures = async (db: Db, signatures: string[]): Promise<Set<string>> => {
  if (signatures.length === 0) return new Set();
  const rows = await db.selectDistinct({ signature: perpFill.signature }).from(perpFill).where(inArray(perpFill.signature, signatures));
  return new Set(rows.map((r) => r.signature));
};

export interface PerpFillRow extends PerpFillInsert {
  symbol: string;
  ticker: string;
  marketType: (typeof perpMarket.$inferSelect)['marketType'];
}

/** Neueste Ausführungen der Wallets eines Nutzers (Positions-Historie). */
export const listPerpFillsForOwners = async (db: Db, owners: string[], limit = 50): Promise<PerpFillRow[]> => {
  if (owners.length === 0) return [];
  const rows = await db
    .select({
      signature: perpFill.signature,
      eventIndex: perpFill.eventIndex,
      ts: perpFill.ts,
      marketId: perpFill.marketId,
      owner: perpFill.owner,
      side: perpFill.side,
      kind: perpFill.kind,
      sizeUnits: perpFill.sizeUnits,
      price: perpFill.price,
      feeUsd: perpFill.feeUsd,
      pnlUsd: perpFill.pnlUsd,
      payoutUsd: perpFill.payoutUsd,
      symbol: perpMarket.symbol,
      marketType: perpMarket.marketType,
      ticker: underlying.ticker,
    })
    .from(perpFill)
    .innerJoin(perpMarket, eq(perpFill.marketId, perpMarket.id))
    .innerJoin(underlying, eq(perpMarket.underlyingId, underlying.id))
    .where(inArray(perpFill.owner, owners))
    .orderBy(desc(perpFill.ts), desc(perpFill.eventIndex))
    .limit(limit);
  return rows.map((r) => ({ ...r, kind: r.kind as PerpFillKind }));
};

/** Fee-Herkunft je Markt und Art seit `from` (Vault-Seite: woher die APR kommt). */
export const perpFeesByMarketSince = async (db: Db, from: Date) => {
  const rows = await db
    .select({
      marketId: perpFill.marketId,
      symbol: perpMarket.symbol,
      kind: perpFill.kind,
      feeUsd: sql<string>`sum(${perpFill.feeUsd})`,
      fills: sql<number>`count(*)::int`,
    })
    .from(perpFill)
    .innerJoin(perpMarket, eq(perpFill.marketId, perpMarket.id))
    .where(gte(perpFill.ts, from))
    .groupBy(perpFill.marketId, perpMarket.symbol, perpFill.kind)
    .orderBy(asc(perpFill.marketId), asc(perpFill.kind));
  return rows.map((r) => ({ ...r, kind: r.kind as PerpFillKind, feeUsd: Number(r.feeUsd) }));
};

// ---- Vault-Snapshots ----------------------------------------------------------

export type PerpVaultSnapshotInsert = typeof perpVaultSnapshot.$inferInsert;

export const insertVaultSnapshot = async (db: Db, row: PerpVaultSnapshotInsert) => {
  await db.insert(perpVaultSnapshot).values(row).onConflictDoNothing();
};

export interface VaultSnapshotPoint {
  ts: Date;
  navUsd: number;
  sharePrice: number;
  utilizationBps: number;
  /** Akkumulator × 1e12 als exakter String (bigint-fähig) */
  accFeePerShare: string;
  cumFeesUsd: number;
  cumBorrowFeesUsd: number;
}

export const listVaultSnapshots = async (db: Db, from: Date): Promise<VaultSnapshotPoint[]> => {
  const rows = await db
    .select({
      ts: perpVaultSnapshot.ts,
      navUsd: perpVaultSnapshot.navUsd,
      sharePrice: perpVaultSnapshot.sharePrice,
      utilizationBps: perpVaultSnapshot.utilizationBps,
      accFeePerShare: perpVaultSnapshot.accFeePerShare,
      cumFeesUsd: perpVaultSnapshot.cumFeesUsd,
      cumBorrowFeesUsd: perpVaultSnapshot.cumBorrowFeesUsd,
    })
    .from(perpVaultSnapshot)
    .where(gte(perpVaultSnapshot.ts, from))
    .orderBy(asc(perpVaultSnapshot.ts));
  return rows.map((r) => ({
    ts: r.ts,
    navUsd: Number(r.navUsd),
    sharePrice: Number(r.sharePrice),
    utilizationBps: r.utilizationBps,
    accFeePerShare: r.accFeePerShare,
    cumFeesUsd: Number(r.cumFeesUsd),
    cumBorrowFeesUsd: Number(r.cumBorrowFeesUsd),
  }));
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
