import { Redis } from 'ioredis';
import { env } from './env.ts';

export const createRedis = () => new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

// ---------------------------------------------------------------------------
// Gemeinsame Key-/Kanal-Kontrakte zwischen worker und ws-fanout (plan.md §6/§7)
// ---------------------------------------------------------------------------

/** Pub/Sub-Kanal pro Token: alle Preis-Updates für Browser-Clients. */
export const priceChannel = (symbol: string) => `price:${symbol}`;

/**
 * Viewer-Signal (stärkste Scheduler-Information, plan.md §6):
 * ws-fanout hält `viewers:<mint>` solange ein Abonnent da ist (TTL-refresh)
 * und lässt den Key nach dem letzten Abonnenten `viewer_decay_s` weiterleben.
 * Scheduler: Key existiert => Viewer-Faktor aktiv.
 */
export const viewersKey = (mint: string) => `viewers:${mint}`;

/** ws-fanout -> Scheduler: "Seite geöffnet, Token sofort fällig stellen". */
export const SCHED_TOUCH_CHANNEL = 'sched:touch'; // Payload: mint

/** Due-Queue: Sorted Set, member = mint, score = dueAt (ms epoch). */
export const DUE_QUEUE_KEY = 'due';

/** Volatilitäts-Hochstufung: Key existiert (mit TTL) => Faktor aktiv. */
export const volatilityKey = (mint: string) => `vol:${mint}`;

/** Aktivitäts-EMA aus dem Basis-Sweep (Hash: traders, volume). */
export const activityKey = (mint: string) => `activity:${mint}`;

/** Quote-Cache: exec-Preise 1k/10k/100k, TTL ~ quote_interval_s. */
export const quoteKey = (mint: string, side: 'buy' | 'sell', sizeUsd: number) =>
  `quote:${mint}:${side}:${sizeUsd}`;

// ---------------------------------------------------------------------------
// Perps (PERP-CONCEPT.md): Index-Ticks der Off-Chain-Engine (V1) — später
// spiegelt der Publisher dieselben Werte on-chain.
// ---------------------------------------------------------------------------

/** Pub/Sub-Kanal je Perp-Markt (eigener Präfix, nicht price:). */
export const perpChannel = (marketSymbol: string) => `perp:${marketSymbol}`;

/** Letzter Index-Zustand je Markt (JSON = PerpIndexMessage). */
export const perpIndexKey = (marketId: number) => `perp:index:${marketId}`;

export type PerpPhase = 'open' | 'closed' | 'halted';

/** Quality-Bitflags (perp_index_point.quality) */
export const PERP_QUALITY = {
  FAIR_STALE: 1,
  AMPEL_DEGRADED: 2,
  WIDE_CONF: 4,
  CLAMPED: 8,
} as const;

export interface PerpIndexMessage {
  marketId: number;
  symbol: string;
  marketType: 'index' | 'convergence' | 'pre_ipo';
  index: number; // M1/M3: USD je Einheit; M2: 10000 + spread_bp
  conf: number | null;
  phase: PerpPhase;
  quality: number; // Bitflags PERP_QUALITY
  leverageMaxX10: number;
  ts: string; // ISO
}

// ---------------------------------------------------------------------------
// Jupiter-Budget messen (Hebel 3, 02.09.2026): Zähler je Key und Minute,
// worker UND web zählen in dieselben Keys; Methodik-Seite liest sie.
// ---------------------------------------------------------------------------

/** Minuten-Bucket (UTC) als 'YYYYMMDDHHmm'. */
export const minuteBucket = (d = new Date()): string => d.toISOString().slice(0, 16).replace(/[-T:]/g, '');

/** Calls je Jupiter-Key und Minute; `status429` zählt Rate-Limit-Treffer separat. */
export const jupiterBudgetKey = (key: 'A' | 'B', bucket: string, kind: 'calls' | '429' = 'calls') =>
  `jup:${kind}:${key}:${bucket}`;

export const JUPITER_BUDGET_TTL_S = 3 * 3600;

/** Nachricht auf priceChannel — trägt Alter (blockId/updatedAt) fürs Badge. */
export interface PriceMessage {
  mint: string;
  symbol: string;
  price: number; // roh
  priceScaled: number | null;
  fairValue: number | null;
  spreadBps: number | null; // null wenn Referenz stale/fehlt
  refIsStale: boolean;
  /** 'pyth' (live) | 'finnhub' (verzögert) | null — ehrlich zur Quelle */
  refSource?: string | null;
  priceBlockId: number | null;
  srcUpdatedAt: string | null; // ISO, aus Jupiter updatedAt
  ts: string; // ISO, Zeitpunkt des Polls
}
