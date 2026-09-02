-- Perp-Index-Ticks als Hypertable (PERP-CONCEPT.md V1). Retention läuft wie
-- bei den anderen Zeitreihen als BullMQ-Job (drop_chunks), keine Policy.
SELECT create_hypertable('perp_index_point', 'ts', chunk_time_interval => interval '1 day', migrate_data => true);
