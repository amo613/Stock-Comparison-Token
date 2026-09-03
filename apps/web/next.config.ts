import type { NextConfig } from 'next';

import { join } from 'node:path';

const nextConfig: NextConfig = {
  // @ssc/shared wird als TS-Quelle konsumiert — Next transpiliert es mit.
  transpilePackages: ['@ssc/shared'],
  // @anchor-lang/core hat keine `exports`-Map: gebündelt nähme Webpack den ESM-Build
  // (kein Default-Export, kein `Wallet`). Serverseitig nativ laden = derselbe CJS-Build,
  // den tsx (Worker, Scripts) und Vitest sehen. Client-Code importiert nur `perp/constants`.
  serverExternalPackages: ['@anchor-lang/core'],
  // Monorepo-Root explizit (in ~ liegt eine fremde package-lock.json,
  // die Nexts Workspace-Erkennung sonst verwirrt).
  outputFileTracingRoot: join(__dirname, '../..'),
  // Privy importiert seinen Farcaster-Mini-App-Connector optional; ohne das
  // Optionale Peer-Pakete warnen webpack bei jedem Build. Wir nutzen weder
  // Farcaster noch Valkey (BullMQ-Client-Option) — Module bewusst leer auflösen
  // statt ungenutzte Pakete zu installieren.
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      '@farcaster/mini-app-solana': false,
      '@valkey/valkey-glide': false,
    };
    return config;
  },
};

export default nextConfig;
