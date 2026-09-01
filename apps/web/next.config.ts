import type { NextConfig } from 'next';

import { join } from 'node:path';

const nextConfig: NextConfig = {
  // @ssc/shared wird als TS-Quelle konsumiert — Next transpiliert es mit.
  transpilePackages: ['@ssc/shared'],
  // Monorepo-Root explizit (in ~ liegt eine fremde package-lock.json,
  // die Nexts Workspace-Erkennung sonst verwirrt).
  outputFileTracingRoot: join(__dirname, '../..'),
};

export default nextConfig;
