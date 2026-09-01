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
