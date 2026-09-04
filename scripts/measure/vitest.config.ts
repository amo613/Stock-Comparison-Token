import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['*.test.ts'],
    // logic.ts ist env-frei; Stubs nur, falls transitive shared-Imports
    // env.ts ziehen (Muster wie apps/worker/vitest.config.ts).
    env: {
      DATABASE_URL: 'postgresql://test:test@localhost/test',
      JUPITER_API_KEY: 'test-api-key',
    },
  },
});
