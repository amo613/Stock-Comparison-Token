// Sanity-Check der Datenbank (Railway-TimescaleDB): Tabellen, Hypertables, Seeds. Nach Migrationen
// und Deploys ausführen: npx tsx scripts/db-check.ts
import { sql } from 'drizzle-orm';
import { createDb } from '@ssc/shared/db/client';

const db = createDb();

const tables = await db.execute(
  sql`SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1`,
);
console.log(`tables (${tables.rows.length}):`, tables.rows.map((r) => r.table_name).join(', '));

const hyper = await db.execute(
  sql`SELECT hypertable_name FROM timescaledb_information.hypertables ORDER BY 1`,
);
console.log('hypertables:', hyper.rows.map((r) => r.hypertable_name).join(', '));

const cfg = await db.execute(sql`SELECT count(*)::int AS n FROM config`);
const iss = await db.execute(sql`SELECT slug FROM issuer ORDER BY id`);
console.log(`config rows: ${cfg.rows[0]?.n} | issuers: ${iss.rows.map((r) => r.slug).join(', ')}`);
