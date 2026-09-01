import { defineConfig } from 'drizzle-kit';

try {
  process.loadEnvFile('.env.local');
} catch {
  /* Env kommt dann aus der Umgebung (CI/Railway) */
}

// Migrationen laufen über die DIREKTE Verbindung (plan.md §5).
const url = (process.env.NEON_DB_URL ?? '').replace('-pooler.', '.');

export default defineConfig({
  schema: './packages/shared/src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: { url },
});
