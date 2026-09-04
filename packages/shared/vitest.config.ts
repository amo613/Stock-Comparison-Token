import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // Deterministische Stubs — Tests hängen nie an echten Secrets.
    env: {
      DATABASE_URL: 'postgresql://test:test@localhost/test',
      JUPITER_API_KEY: 'test-api-key',
      JUPITER_API_KEY_2: 'test-api-key-2',
      JUPITER_REFERRAL_ACCOUNT: 'TestReferralAccount1111111111111111111111111',
      FINNHUB_API_KEY: 'test-finnhub-key',
    },
  },
});
