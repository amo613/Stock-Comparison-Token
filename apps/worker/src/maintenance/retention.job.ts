// Retention (plan.md §5): kein add_retention_policy auf Neon — täglicher
// drop_chunks-Job, Intervalle aus dem Kommentarblock in schema.sql.
import { sql } from 'drizzle-orm';
import type { JobCtx, JobDef } from '../types.ts';

const run = async ({ db }: JobCtx): Promise<void> => {
  await db.execute(sql`SELECT drop_chunks('price_point',   INTERVAL '14 days')`);
  await db.execute(sql`SELECT drop_chunks('quote',         INTERVAL '30 days')`);
  await db.execute(sql`SELECT drop_chunks('price_ohlc_1m', INTERVAL '90 days')`);
  // Perp-Index-Ticks (PERP-CONCEPT V1): M1 tickt bei jedem Pyth-Update
  // (~8,6k Zeilen/Tag/Markt) — 30 Tage reichen für Methodik/Charts.
  await db.execute(sql`SELECT drop_chunks('perp_index_point', INTERVAL '30 days')`);
  // Dauerhaft (schema.sql §5): price_ohlc_1h, reference_price, issuer_price,
  // token_metrics, shares_multiplier_history.
};

export const retentionJob: JobDef = {
  name: 'retention',
  everyMs: 24 * 3_600_000,
  run,
};
