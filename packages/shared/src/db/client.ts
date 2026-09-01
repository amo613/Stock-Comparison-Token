import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { env } from '../env.ts';
import * as schema from './schema.ts';

// neon-http: stateless über fetch — verträgt Neon Scale-to-Zero ohne
// Connection-Pool-Sorgen und läuft identisch in worker, web und scripts.
export const createDb = (url: string = env.NEON_DB_URL) => drizzle(neon(url), { schema });

export type Db = ReturnType<typeof createDb>;

let _db: Db | undefined;
export const getDb = (): Db => (_db ??= createDb());
