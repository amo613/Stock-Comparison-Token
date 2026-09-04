import { defineConfig } from 'drizzle-kit';

try {
  process.loadEnvFile('.env.local');
} catch {
  /* Env kommt dann aus der Umgebung (CI/Railway) */
}

// Migrationen laufen gegen DATABASE_URL — lokal die TCP-Proxy-URL der Railway-TimescaleDB.
export default defineConfig({
  schema: './packages/shared/src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
});
