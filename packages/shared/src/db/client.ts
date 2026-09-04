import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '../env.ts';
import * as schema from './schema.ts';

// node-postgres-Pool auf die TimescaleDB im Railway-Projekt (seit 04.09.2026, vorher
// Neon über HTTP). Ein Pool je Prozess: Worker, Web und Scripts sind langlebige
// Node-Prozesse; Scripts beenden sich per process.exit, der Pool hält sie nicht offen.
export const createDb = (url: string = env.DATABASE_URL) =>
  drizzle(new Pool({ connectionString: url, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 }), { schema });

export type Db = ReturnType<typeof createDb>;

let _db: Db | undefined;
export const getDb = (): Db => (_db ??= createDb());
