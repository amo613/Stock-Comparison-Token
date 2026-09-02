import { listPerpMarkets } from '../../../../features/perp/markets.ts';
import { withErrors } from '../../../../lib/api-helpers.ts';
import { getDb } from '../../../../lib/db.ts';
import { getRedis } from '../../../../lib/redis.ts';

export const dynamic = 'force-dynamic';

/** Alle Perp-Märkte + letzter Index (Redis, sonst DB, sonst null) — PERP-CONCEPT Kap. 4 C.4. */
export const GET = withErrors(async () =>
  Response.json({ markets: await listPerpMarkets(getDb(), getRedis()) }),
);
