-- Alles, was Drizzle nicht abbildet (schema.sql v3): Extensions, Hypertables,
-- trgm-Indizes, config-Seed. Neon: nur Apache-2-Timescale — Rollups und
-- Retention laufen als BullMQ-Jobs, NICHT als Timescale-Policies.

CREATE EXTENSION IF NOT EXISTS timescaledb;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint

-- Suche (plan.md §11: Suche via pg_trgm)
CREATE INDEX IF NOT EXISTS underlying_ticker_trgm ON underlying USING gin (ticker gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS underlying_name_trgm ON underlying USING gin (name gin_trgm_ops);
--> statement-breakpoint

-- Zeitreihen als Hypertables (Chunk-Intervalle aus schema.sql v3)
SELECT create_hypertable('reference_price', 'ts', chunk_time_interval => interval '7 days', migrate_data => true);
--> statement-breakpoint
SELECT create_hypertable('price_point', 'ts', chunk_time_interval => interval '1 day', migrate_data => true);
--> statement-breakpoint
SELECT create_hypertable('quote', 'ts', chunk_time_interval => interval '1 day', migrate_data => true);
--> statement-breakpoint
SELECT create_hypertable('issuer_price', 'ts', chunk_time_interval => interval '7 days', migrate_data => true);
--> statement-breakpoint
SELECT create_hypertable('token_metrics', 'ts', chunk_time_interval => interval '7 days', migrate_data => true);
--> statement-breakpoint
SELECT create_hypertable('price_ohlc_1m', 'bucket', chunk_time_interval => interval '7 days', migrate_data => true);
--> statement-breakpoint
SELECT create_hypertable('price_ohlc_1h', 'bucket', chunk_time_interval => interval '30 days', migrate_data => true);
--> statement-breakpoint

-- Konfiguration — ohne Deploy änderbar (Werte = CONFIG_DEFAULTS in shared)
INSERT INTO config (key, value, description) VALUES
    ('min_liquidity_usd',      25000, 'Jupiter-liquidity-Minimum für liquid'),
    ('min_traders_24h',           10, 'Unique Trader 24h für liquid'),
    ('max_impact_10k_bps',       150, 'Max. Slippage bei 10k für liquid'),
    ('promote_after_runs',         3, 'Ampel-Aufstieg nach N Läufen (~9h)'),
    ('demote_after_runs',          8, 'Ampel-Abstieg nach N Läufen (24h)'),
    ('stale_ref_max_age_min',     15, 'Pyth älter als N Minuten -> stale'),
    ('max_conf_ratio_bps',       100, 'conf/price über N bps -> unsicher markieren'),
    ('pyth_poll_interval_s',      10, 'Hermes-Poll für Referenzkurse'),
    ('delayed_ref_max_age_min',   45, 'Stale-Schwelle für verzögerte Referenzen (Finnhub)'),
    ('finnhub_budget_per_run',   600, 'Finnhub-Calls je 15-min-Lauf (Free-Tier 60/min)'),
    ('sweep_interval_s',          30, 'Basis-Sweep über den Tag-Endpunkt'),
    ('sched_rps_budget_x100',     70, 'Scheduler-Budget in RPS*100 (0,70 RPS)'),
    ('sched_batch_size',          50, 'Mints pro /price/v3-Call'),
    ('sched_base_interval_ms', 60000, 'Basis-Intervall der Score-Formel'),
    ('sched_min_interval_ms',   2000, 'Untergrenze für heiße Token'),
    ('viewer_factor',             10, 'Score-Faktor bei aktiven Viewern'),
    ('viewer_decay_s',            60, 'Abklingzeit nach letztem Viewer'),
    ('volatility_trigger_bps',    30, 'Preisbewegung seit letztem Poll -> hochstufen'),
    ('usdprice_is_scaled',         1, '0=roh, 1=skaliert. GEMESSEN 31.08.2026: skaliert (MEASUREMENTS.md, Messung 2)'),
    ('quote_interval_s',          15, 'Quote-Refresh für Viewer- und Top-Token'),
    ('quote_top_n',               25, 'Top-N nach Aktivität mit Dauer-Quotes'),
    ('mult_hot_interval_min',     15, 'Multiplikator-Poll für Viewer/Top-Token'),
    ('jupiter_fee_bps',            0, 'Integrator-Gebühr. BLEIBT 0 bis Messung Woche 6.')
ON CONFLICT (key) DO NOTHING;
