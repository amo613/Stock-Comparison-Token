import type { Db } from '../client.ts';
import { config } from '../schema.ts';

// Defaults = Seed-Werte (drizzle/0001_timescale.sql). Fallback, damit Jobs
// auch bei fehlender Zeile deterministisch laufen.
export const CONFIG_DEFAULTS = {
  // Ampel-Schwellen
  min_liquidity_usd: 25000,
  min_traders_24h: 10,
  max_impact_10k_bps: 150,
  promote_after_runs: 3,
  demote_after_runs: 8,
  // Referenz
  stale_ref_max_age_min: 15,
  max_conf_ratio_bps: 100,
  pyth_poll_interval_s: 10,
  // Verzögerte Long-Tail-Referenz (Finnhub, Option A): eigene Stale-Schwelle
  // (Quote darf verzögert sein) + Call-Budget je 15-min-Lauf (Free-Tier 60/min)
  delayed_ref_max_age_min: 45,
  finnhub_budget_per_run: 600,
  // Preis-Pipeline
  sweep_interval_s: 30,
  sched_rps_budget_x100: 70,
  sched_batch_size: 50,
  sched_base_interval_ms: 60000,
  sched_min_interval_ms: 2000,
  viewer_factor: 10,
  viewer_decay_s: 60,
  volatility_trigger_bps: 30,
  // Jupiters usdPrice-Semantik: 0 = roh, 1 = bereits skaliert.
  // GEMESSEN am 31.08.2026 (Messung 2, MEASUREMENTS.md): SKALIERT — Beweis
  // u.a. NFLX mult=10: usd/ref=1.012. Verdikt 7×scaled, 0×raw.
  usdprice_is_scaled: 1,
  // Quotes
  quote_interval_s: 15,
  quote_top_n: 25,
  // Multiplikator
  mult_hot_interval_min: 15,
  // Handel — BLEIBT 0 bis Messung Woche 6 (plan.md §8)
  jupiter_fee_bps: 0,
} as const;

export type ConfigKey = keyof typeof CONFIG_DEFAULTS;
export type AppConfig = Record<ConfigKey, number>;

let cache: { value: AppConfig; loadedAt: number } | null = null;
const CACHE_MS = 30_000;

/** Config aus der DB, 30 s prozesslokal gecacht — ohne Deploy änderbar. */
export const getConfig = async (db: Db): Promise<AppConfig> => {
  if (cache && Date.now() - cache.loadedAt < CACHE_MS) return cache.value;
  const rows = await db.select().from(config);
  const merged: AppConfig = { ...CONFIG_DEFAULTS };
  for (const row of rows) {
    if (row.key in merged) merged[row.key as ConfigKey] = Number(row.value);
  }
  cache = { value: merged, loadedAt: Date.now() };
  return merged;
};

export const clearConfigCache = () => {
  cache = null;
};
