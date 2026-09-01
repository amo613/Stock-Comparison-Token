import { sql } from 'drizzle-orm';
import type { Db } from '../client.ts';
import { pricePoint, referencePrice, tokenLatest } from '../schema.ts';

/** numeric-Spalten erwarten Strings; null bleibt null. */
export const numStr = (n: number | null | undefined): string | null =>
  n == null || Number.isNaN(n) ? null : String(n);

/**
 * Spalten-Decken: EIN absurder Ausreißer (gemessen: USARon mit
 * priceChange +1.000.251 % aus einem toten Pool) ließ sonst den GESAMTEN
 * Batch-Insert mit "numeric field overflow" platzen — und alle andere Token
 * verloren ihre Werte gleich mit. Über der Decke ist der Wert offensichtlich
 * Datenmüll => ehrlich null (nie kappen, das wäre ein erfundener Wert).
 */
export const bounded = (n: number | null | undefined, max: number): string | null =>
  n == null || Number.isNaN(n) || Math.abs(n) > max ? null : String(n);

export const boundedInt = (n: number | null | undefined, max: number): number | null =>
  n == null || Number.isNaN(n) || Math.abs(n) > max ? null : Math.round(n);

const MAX_PRICE = 1e11; // numeric(20,8)
const MAX_USD = 1e17; // numeric(20,2)
const MAX_PCT = 999_999; // numeric(10,4)
const MAX_SPREAD_BPS = 10_000_000; // |1000x| daneben = toter Preis, kein Spread

export interface TokenLatestUpsert {
  tokenId: number;
  price?: number | null;
  priceScaled?: number | null;
  refPrice?: number | null;
  refIsStale?: boolean | null;
  fairValue?: number | null;
  spreadVsFairBps?: number | null;
  issuerPrice?: number | null;
  liquidityUsd?: number | null;
  volume24hUsd?: number | null;
  traders24h?: number | null;
  holderCount?: number | null;
  execPrice1k?: number | null;
  execPrice10k?: number | null;
  execPrice100k?: number | null;
  depth1kBps?: number | null;
  priceBlockId?: number | null;
  srcUpdatedAt?: Date | null;
  change24hPct?: number | null;
}

/** Hot-Path des Sweeps/Schedulers: Ist-Zustand je Token upserten. */
export const upsertTokenLatest = async (db: Db, rows: TokenLatestUpsert[]) => {
  if (rows.length === 0) return;
  await db
    .insert(tokenLatest)
    .values(
      rows.map((r) => ({
        tokenId: r.tokenId,
        updatedAt: new Date(),
        price: bounded(r.price, MAX_PRICE),
        priceScaled: bounded(r.priceScaled, MAX_PRICE),
        refPrice: bounded(r.refPrice, MAX_PRICE),
        refIsStale: r.refIsStale ?? null,
        fairValue: bounded(r.fairValue, MAX_PRICE),
        spreadVsFairBps: boundedInt(r.spreadVsFairBps, MAX_SPREAD_BPS),
        issuerPrice: bounded(r.issuerPrice, MAX_PRICE),
        liquidityUsd: bounded(r.liquidityUsd, MAX_USD),
        volume24hUsd: bounded(r.volume24hUsd, MAX_USD),
        traders24h: r.traders24h ?? null,
        holderCount: r.holderCount ?? null,
        execPrice1k: bounded(r.execPrice1k, MAX_PRICE),
        execPrice10k: bounded(r.execPrice10k, MAX_PRICE),
        execPrice100k: bounded(r.execPrice100k, MAX_PRICE),
        depth1kBps: r.depth1kBps ?? null,
        priceBlockId: r.priceBlockId ?? null,
        srcUpdatedAt: r.srcUpdatedAt ?? null,
        change24hPct: bounded(r.change24hPct, MAX_PCT),
      })),
    )
    .onConflictDoUpdate({
      target: tokenLatest.tokenId,
      set: {
        updatedAt: sql`excluded.updated_at`,
        price: sql`COALESCE(excluded.price, ${tokenLatest.price})`,
        priceScaled: sql`COALESCE(excluded.price_scaled, ${tokenLatest.priceScaled})`,
        refPrice: sql`COALESCE(excluded.ref_price, ${tokenLatest.refPrice})`,
        refIsStale: sql`COALESCE(excluded.ref_is_stale, ${tokenLatest.refIsStale})`,
        fairValue: sql`excluded.fair_value`,
        spreadVsFairBps: sql`excluded.spread_vs_fair_bps`,
        issuerPrice: sql`COALESCE(excluded.issuer_price, ${tokenLatest.issuerPrice})`,
        liquidityUsd: sql`COALESCE(excluded.liquidity_usd, ${tokenLatest.liquidityUsd})`,
        volume24hUsd: sql`COALESCE(excluded.volume_24h_usd, ${tokenLatest.volume24hUsd})`,
        traders24h: sql`COALESCE(excluded.traders_24h, ${tokenLatest.traders24h})`,
        holderCount: sql`COALESCE(excluded.holder_count, ${tokenLatest.holderCount})`,
        execPrice1k: sql`COALESCE(excluded.exec_price_1k, ${tokenLatest.execPrice1k})`,
        execPrice10k: sql`COALESCE(excluded.exec_price_10k, ${tokenLatest.execPrice10k})`,
        execPrice100k: sql`COALESCE(excluded.exec_price_100k, ${tokenLatest.execPrice100k})`,
        depth1kBps: sql`COALESCE(excluded.depth_1k_bps, ${tokenLatest.depth1kBps})`,
        priceBlockId: sql`COALESCE(excluded.price_block_id, ${tokenLatest.priceBlockId})`,
        srcUpdatedAt: sql`COALESCE(excluded.src_updated_at, ${tokenLatest.srcUpdatedAt})`,
        change24hPct: sql`COALESCE(excluded.change_24h_pct, ${tokenLatest.change24hPct})`,
      },
    });
};

export interface TokenActivityUpsert {
  tokenId: number;
  liquidityUsd?: number | null;
  volume24hUsd?: number | null;
  traders24h?: number | null;
  holderCount?: number | null;
  change24hPct?: number | null;
}

/**
 * Sweep-Pfad (Messung 4, MEASUREMENTS.md): der Tag-Call liefert nur noch
 * Metadaten/Aktivität — Preisfelder gehören dem Scheduler (/price/v3) und
 * werden hier bewusst NICHT angefasst (auch updatedAt nicht: das würde
 * 99 s alte Tag-Daten frischer aussehen lassen, als sie sind).
 */
export const upsertTokenActivity = async (db: Db, rows: TokenActivityUpsert[]) => {
  if (rows.length === 0) return;
  await db
    .insert(tokenLatest)
    .values(
      rows.map((r) => ({
        tokenId: r.tokenId,
        updatedAt: new Date(),
        liquidityUsd: bounded(r.liquidityUsd, MAX_USD),
        volume24hUsd: bounded(r.volume24hUsd, MAX_USD),
        traders24h: r.traders24h ?? null,
        holderCount: r.holderCount ?? null,
        change24hPct: bounded(r.change24hPct, MAX_PCT),
      })),
    )
    .onConflictDoUpdate({
      target: tokenLatest.tokenId,
      set: {
        liquidityUsd: sql`COALESCE(excluded.liquidity_usd, ${tokenLatest.liquidityUsd})`,
        volume24hUsd: sql`COALESCE(excluded.volume_24h_usd, ${tokenLatest.volume24hUsd})`,
        traders24h: sql`COALESCE(excluded.traders_24h, ${tokenLatest.traders24h})`,
        holderCount: sql`COALESCE(excluded.holder_count, ${tokenLatest.holderCount})`,
        change24hPct: sql`COALESCE(excluded.change_24h_pct, ${tokenLatest.change24hPct})`,
      },
    });
};

export interface PricePointInsert {
  tokenId: number;
  ts: Date;
  price: number;
  liquidityUsd?: number | null;
  blockId?: number | null;
  srcUpdatedAt?: Date | null;
}

export const insertPricePoints = async (db: Db, rows: PricePointInsert[]) => {
  // price ist NOT NULL — Zeilen mit Müll-Preisen fliegen ganz raus
  const clean = rows.filter((r) => bounded(r.price, MAX_PRICE) != null);
  if (clean.length === 0) return;
  await db
    .insert(pricePoint)
    .values(
      clean.map((r) => ({
        tokenId: r.tokenId,
        ts: r.ts,
        price: String(r.price),
        liquidityUsd: bounded(r.liquidityUsd, MAX_USD),
        blockId: r.blockId ?? null,
        srcUpdatedAt: r.srcUpdatedAt ?? null,
      })),
    )
    .onConflictDoNothing();
};

export interface ReferencePriceInsert {
  underlyingId: number;
  ts: Date;
  price: number;
  conf?: number | null;
  publishTime?: Date | null;
  isStale: boolean;
  /** 'pyth' (Default) | 'finnhub' — Quelle steht ehrlich an jeder Zeile */
  source?: string;
}

export const insertReferencePrices = async (db: Db, rows: ReferencePriceInsert[]) => {
  if (rows.length === 0) return;
  await db
    .insert(referencePrice)
    .values(
      rows.map((r) => ({
        underlyingId: r.underlyingId,
        ts: r.ts,
        price: String(r.price),
        conf: numStr(r.conf),
        publishTime: r.publishTime ?? null,
        isStale: r.isStale,
        source: r.source ?? 'pyth',
      })),
    )
    .onConflictDoNothing();
};
