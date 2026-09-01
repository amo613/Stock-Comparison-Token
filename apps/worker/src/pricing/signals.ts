// App-interne Signal-Logik der Preis-Pipeline: Referenz-Cache (ref:<id>),
// Preisänderungs-/Volatilitäts-Entscheidung und Viewer-Scan. Pure Funktionen
// hier, IO dünn in den Jobs.
import type { Redis } from 'ioredis';
import { isStale } from '@ssc/shared/clients/pyth';
import {
  fairTokenPrice,
  normalizeUsdPrice,
  scaledPrice,
  spreadBps,
} from '@ssc/shared/math/pricing';
import { viewersKey } from '@ssc/shared/redis';

/** Referenz je Underlying in Redis — schreibt der Pyth-Job (JSON). */
export interface RefValue {
  price: number;
  publishTime: string; // ISO
  stale: boolean;
  /** 'pyth' (live) | 'finnhub' (verzögert). Fehlt bei Alt-Werten => 'pyth'. */
  source?: string;
  /** Quellen-eigene Stale-Schwelle (verzögerte Quellen brauchen mehr Luft). */
  maxAgeMin?: number;
}

export const refKey = (underlyingId: number) => `ref:${underlyingId}`;

export const parseRef = (raw: string | null): RefValue | null => {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<RefValue>;
    return typeof v.price === 'number' &&
      typeof v.publishTime === 'string' &&
      typeof v.stale === 'boolean'
      ? {
          price: v.price,
          publishTime: v.publishTime,
          stale: v.stale,
          source: typeof v.source === 'string' ? v.source : undefined,
          maxAgeMin: typeof v.maxAgeMin === 'number' ? v.maxAgeMin : undefined,
        }
      : null;
  } catch {
    return null;
  }
};

/**
 * Staleness beim LESEN erneut prüfen: stirbt der Pyth-Job, bliebe ein
 * eingefrorener Ref sonst ewig "frisch" und produzierte Phantom-Spreads
 * (plan.md §3.3: stale => KEIN Spread, NULL, nie 0).
 */
export const refIsEffectivelyStale = (ref: RefValue, maxAgeMin: number, now = new Date()): boolean => {
  const t = new Date(ref.publishTime).getTime();
  // Verzögerte Quellen (Finnhub) tragen ihre eigene Schwelle mit — eine
  // 15-min-alte Delayed-Quote ist normal, kein Stale-Signal.
  const effectiveMax = ref.maxAgeMin ?? maxAgeMin;
  return ref.stale || Number.isNaN(t) || isStale(new Date(t), effectiveMax, now);
};

/** Volatilitäts-Key-TTL (plan.md §6: "nach Minuten abklingen"). */
export const VOLATILITY_TTL_S = 300;

/** Preis-Signale gegen den letzten bekannten Preis (activity-Hash). */
export const decidePriceSignals = (
  lastPrice: number | null,
  price: number,
  triggerBps: number,
): { changed: boolean; volatile: boolean } => {
  if (lastPrice == null || !(lastPrice > 0)) {
    return { changed: lastPrice == null || price !== lastPrice, volatile: false };
  }
  const moveBps = (Math.abs(price - lastPrice) / lastPrice) * 10_000;
  return { changed: price !== lastPrice, volatile: moveBps > triggerBps };
};

export interface PricingDecision {
  /** normalisierter roher Preis; null wenn Jupiter keinen Preis lieferte */
  raw: number | null;
  priceScaled: number | null;
  fairValue: number | null;
  spread: number | null;
  refPrice: number | null;
  /** effektiv stale (inkl. Re-Check der publishTime beim Lesen) oder kein Ref */
  refStale: boolean;
  changed: boolean;
  volatile: boolean;
}

/** Gemeinsamer Rechenkern von Sweep und Scheduler je Token. */
export const decidePricing = (i: {
  usdPrice: number | undefined;
  multiplier: number;
  usdPriceIsScaled: boolean;
  lastPrice: number | null;
  triggerBps: number;
  ref: RefValue | null;
  staleMaxAgeMin: number;
  now?: Date;
}): PricingDecision => {
  const now = i.now ?? new Date();
  const refStale = i.ref == null || refIsEffectivelyStale(i.ref, i.staleMaxAgeMin, now);
  const raw =
    typeof i.usdPrice === 'number' && Number.isFinite(i.usdPrice)
      ? normalizeUsdPrice(i.usdPrice, i.multiplier, i.usdPriceIsScaled)
      : null;
  const sig =
    raw == null
      ? { changed: false, volatile: false }
      : decidePriceSignals(i.lastPrice, raw, i.triggerBps);
  const fair =
    i.ref != null && !refStale && i.multiplier > 0 ? fairTokenPrice(i.ref.price, i.multiplier) : null;
  return {
    raw,
    priceScaled: raw == null ? null : scaledPrice(raw, i.multiplier),
    fairValue: fair,
    spread: raw == null ? null : spreadBps(raw, fair),
    refPrice: i.ref?.price ?? null,
    refStale,
    changed: sig.changed,
    volatile: sig.volatile,
  };
};

/** Mints mit aktiven Viewern (ws-fanout hält viewers:<mint> per TTL). */
export const viewerMints = async (redis: Redis): Promise<string[]> => {
  const prefix = viewersKey('');
  const mints: string[] = [];
  let cursor = '0';
  do {
    const [next, keys] = await redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 500);
    cursor = next;
    for (const k of keys) mints.push(k.slice(prefix.length));
  } while (cursor !== '0');
  return mints;
};

export const chunk = <T>(arr: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

/** Pipeline-Ergebnisse auspacken; Fehler eines Commands wirft (keine stillen Fallbacks). */
export const pipelineValues = (
  res: [error: Error | null, result: unknown][] | null,
): unknown[] => {
  if (!res) throw new Error('redis pipeline returned null');
  return res.map(([err, v]) => {
    if (err) throw err;
    return v;
  });
};
