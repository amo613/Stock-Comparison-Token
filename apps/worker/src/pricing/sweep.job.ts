// Basis-Sweep (plan.md §6 Schicht 1) — Rollen nach Messung 4 (MEASUREMENTS.md)
// getrennt: der Tag-Call liefert METADATEN + Aktivitätssignal (Preise dort im
// Median ~99 s alt, als 30-s-Preisquelle ungeeignet); alle Preise kommen
// ausschließlich über /price/v3 aus dem Scheduler (plan.md-§6-Fallback).
import { getTaggedTokens } from '@ssc/shared/clients/jupiter';
import { CONFIG_DEFAULTS } from '@ssc/shared/db/queries/config';
import { listActiveTokens } from '@ssc/shared/db/queries/tokens';
import { upsertTokenActivity, type TokenActivityUpsert } from '@ssc/shared/db/queries/writes';
import { ema } from '@ssc/shared/math/pricing';
import { DUE_QUEUE_KEY, activityKey } from '@ssc/shared/redis';
import type { JobDef } from '../types.ts';
import { pipelineValues } from './signals.ts';

export const sweepJob: JobDef = {
  name: 'sweep',
  everyMs: (cfg) => (cfg.sweep_interval_s ?? CONFIG_DEFAULTS.sweep_interval_s) * 1000,
  async run({ db, redis }) {
    const [jup, active] = await Promise.all([getTaggedTokens('stocks'), listActiveTokens(db)]);
    const byMint = new Map(active.map((t) => [t.mint, t]));
    const matched = jup.flatMap((j) => {
      const t = byMint.get(j.id);
      return t ? [{ j, t }] : [];
    });
    if (matched.length === 0) return;

    // EMA-Vorwerte in einer Pipeline lesen
    const rp = redis.pipeline();
    for (const { t } of matched) rp.hget(activityKey(t.mint), 'traders');
    const prev = pipelineValues(await rp.exec());

    const nowMs = Date.now();
    const wp = redis.pipeline();
    const rows: TokenActivityUpsert[] = [];
    const duePairs: (string | number)[] = [];

    matched.forEach(({ j, t }, i) => {
      const prevEma = prev[i] != null ? Number(prev[i]) : null;
      const tradersEma = ema(prevEma, j.stats1h?.numTraders ?? 0);
      wp.hset(activityKey(t.mint), 'traders', String(tradersEma));
      duePairs.push(nowMs, t.mint);

      // Sparse Payload: fehlt eine Seite (buy/sell), wurde dort 0 gehandelt.
      const vol24 =
        j.stats24h && (j.stats24h.buyVolume != null || j.stats24h.sellVolume != null)
          ? (j.stats24h.buyVolume ?? 0) + (j.stats24h.sellVolume ?? 0)
          : null;
      // priceChange liegt im stats24h-Block, ist aber im shared-Typ nicht deklariert.
      const pc = (j.stats24h as Record<string, unknown> | undefined)?.priceChange;

      rows.push({
        tokenId: t.id,
        liquidityUsd: j.liquidity ?? null,
        volume24hUsd: vol24,
        traders24h: j.stats24h?.numTraders ?? null,
        holderCount: j.holderCount ?? null,
        change24hPct: typeof pc === 'number' ? pc : null,
      });
    });

    // Neue Mints in die Due-Queue; NX lässt bestehende Scores (Scheduler) in Ruhe.
    wp.zadd(DUE_QUEUE_KEY, 'NX', ...duePairs);
    pipelineValues(await wp.exec());
    await upsertTokenActivity(db, rows);
  },
};
