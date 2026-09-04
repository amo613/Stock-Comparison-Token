import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{app,lib,features}/**/*.test.ts'],
    env: {
      DATABASE_URL: 'postgresql://test:test@localhost/test',
      JUPITER_API_KEY: 'test-api-key',
      ADMIN_TOKEN: 'test-admin-token',
      NEXT_PUBLIC_PRIVY_APP_ID: 'test-privy-app',
      NEXT_PUBLIC_PRIVY_CLIENT_ID: 'test-privy-client',
    },
  },
});
