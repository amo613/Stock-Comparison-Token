// Pyth-Referenz-Job (plan.md §3.3): Hermes pollen, ref:<underlyingId> in
// Redis setzen, reference_price-Zeilen nur bei Bewegung schreiben.
import { and, eq, isNotNull } from 'drizzle-orm';
import { getLatestPrices, isStale, type PythPrice } from '@ssc/shared/clients/pyth';
import type { Db } from '@ssc/shared/db/client';
import { getConfig, CONFIG_DEFAULTS } from '@ssc/shared/db/queries/config';
import {
  insertReferencePrices,
  type ReferencePriceInsert,
} from '@ssc/shared/db/queries/writes';
import { underlying } from '@ssc/shared/db/schema';
import type { JobDef } from '../types.ts';
import { getLatestPricesOnChain } from './pyth-onchain-source.ts';
import { chunk, parseRef, pipelineValues, refKey, type RefValue } from './signals.ts';

/** Hermes liefert Feed-IDs ohne 0x-Präfix — beide Seiten normalisieren. */
export const normalizeFeedId = (id: string): string => id.toLowerCase().replace(/^0x/, '');

/**
 * Zeilenflut vermeiden: gepollt wird alle ~10 s, aber außerhalb der
 * Handelszeiten friert publish_time ein — dann nur EINE Zeile beim
 * Stale-Übergang, sonst nur wenn publish_time sich bewegt hat.
 */
export const shouldInsertRefRow = (
  prev: Pick<RefValue, 'publishTime' | 'stale'> | null,
  next: Pick<RefValue, 'publishTime' | 'stale'>,
): boolean => prev == null || prev.publishTime !== next.publishTime || prev.stale !== next.stale;

// Underlyings mit Feed 5 min prozess-cachen — ändern sich nur durch Discovery/Admin.
const FEED_CACHE_MS = 5 * 60_000;
let feedCache: { at: number; rows: { id: number; feedId: string }[] } | null = null;
let hermesDisabledUntil = 0;

const feedUnderlyings = async (db: Db) => {
  if (feedCache && Date.now() - feedCache.at < FEED_CACHE_MS) return feedCache.rows;
  const rows = await db
    .select({ id: underlying.id, feedId: underlying.pythFeedId })
    .from(underlying)
    .where(and(eq(underlying.isActive, true), isNotNull(underlying.pythFeedId)));
  const clean = rows.flatMap((r) => (r.feedId ? [{ id: r.id, feedId: r.feedId }] : []));
  feedCache = { at: Date.now(), rows: clean };
  return clean;
};

export const pythJob: JobDef = {
  name: 'pyth-refs',
  everyMs: (cfg) => (cfg.pyth_poll_interval_s ?? CONFIG_DEFAULTS.pyth_poll_interval_s) * 1000,
  async run({ db, redis }) {
    const cfg = await getConfig(db);
    const feeds = await feedUnderlyings(db);
    if (feeds.length === 0) return;

    const byFeed = new Map<string, PythPrice>();
    // 1) Hermes — funktioniert erst mit Equity-Entitlement (Pyth Pro). Bei
    //    401/403 LAUT auf On-Chain wechseln und Hermes 10 min nicht nerven;
    //    kommt später ein Entitlement, übernimmt Hermes automatisch wieder.
    if (Date.now() >= hermesDisabledUntil) {
      for (const ids of chunk(feeds.map((f) => f.feedId), 100)) {
        try {
          for (const p of await getLatestPrices(ids)) byFeed.set(normalizeFeedId(p.feedId), p);
        } catch (err) {
          if (/HTTP 40[13]/.test(String(err))) {
            hermesDisabledUntil = Date.now() + 10 * 60_000;
            console.warn(
              '[pyth-refs] Hermes ohne Entitlement (401/403) — On-Chain-Quelle übernimmt, nächster Hermes-Versuch in 10 min',
            );
            break;
          }
          console.error('[pyth-refs] hermes chunk failed:', err); // andere Chunks laufen weiter
        }
      }
    }
    // 2) On-Chain-Push-Oracle für alles, was Hermes nicht geliefert hat
    //    (deckt den heißen Kern ab; Rest bleibt ehrlich ohne Referenz).
    const missing = feeds.map((f) => f.feedId).filter((id) => !byFeed.has(normalizeFeedId(id)));
    if (missing.length > 0) {
      try {
        for (const p of await getLatestPricesOnChain(missing)) {
          byFeed.set(normalizeFeedId(p.feedId), p);
        }
      } catch (err) {
        console.error('[pyth-refs] onchain source failed:', err);
      }
    }
    const hits = feeds.flatMap((f) => {
      const p = byFeed.get(normalizeFeedId(f.feedId));
      return p ? [{ underlyingId: f.id, p }] : [];
    });
    if (hits.length === 0) return;

    const prevRaw = await redis.mget(...hits.map((h) => refKey(h.underlyingId)));
    const now = new Date();
    const inserts: ReferencePriceInsert[] = [];
    const wp = redis.pipeline();
    hits.forEach(({ underlyingId, p }, i) => {
      const stale = isStale(p.publishTime, cfg.stale_ref_max_age_min, now);
      const next: RefValue = {
        price: p.price,
        publishTime: p.publishTime.toISOString(),
        stale,
        source: 'pyth',
      };
      const prev = parseRef(prevRaw[i] ?? null);
      if (shouldInsertRefRow(prev, next)) {
        inserts.push({
          underlyingId,
          ts: now,
          price: p.price,
          conf: p.conf,
          publishTime: p.publishTime,
          isStale: stale,
        });
      }
      wp.set(refKey(underlyingId), JSON.stringify(next));
    });
    pipelineValues(await wp.exec());
    await insertReferencePrices(db, inserts);
  },
};
