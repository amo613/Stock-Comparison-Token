// Rollup-Jobs (plan.md §5): Neon kann keine Continuous Aggregates (Apache-2-
// Timescale), deshalb idempotentes INSERT..SELECT — Muster EXAKT aus schema.sql.
// Fenster = Redis-Watermark bis letzte volle Minute/Stunde (watermark.ts).
import { sql, type SQL } from 'drizzle-orm';
import type { JobCtx, JobDef } from '../types.ts';
import { parseWatermark, rollupWindow } from './watermark.ts';

const MIN = 60_000;
const HOUR = 3_600_000;

const runRollup = async (
  ctx: JobCtx,
  key: string,
  bucketMs: number,
  initLookbackMs: number,
  insertSql: (from: Date, to: Date) => SQL,
): Promise<void> => {
  const wm = parseWatermark(await ctx.redis.get(key));
  const win = rollupWindow(wm, Date.now(), bucketMs, initLookbackMs);
  if (!win) return;
  await ctx.db.execute(insertSql(win.from, win.to));
  // Watermark erst NACH erfolgreichem Insert — bei Fehlern läuft das Fenster
  // beim nächsten Takt einfach erneut (Insert ist idempotent).
  await ctx.redis.set(key, String(win.to.getTime()));
};

const sql1m = (from: Date, to: Date) => sql`
  INSERT INTO price_ohlc_1m (bucket, token_id, open, high, low, close)
  SELECT time_bucket('1 minute', ts), token_id,
         first(price, ts), max(price), min(price), last(price, ts)
  FROM price_point
  WHERE ts >= ${from} AND ts < ${to}
  GROUP BY 1, 2
  ON CONFLICT (token_id, bucket) DO UPDATE
    SET high  = GREATEST(price_ohlc_1m.high, EXCLUDED.high),
        low   = LEAST(price_ohlc_1m.low,  EXCLUDED.low),
        close = EXCLUDED.close`;

const sql1h = (from: Date, to: Date) => sql`
  INSERT INTO price_ohlc_1h (bucket, token_id, open, high, low, close)
  SELECT time_bucket('1 hour', bucket), token_id,
         first(open, bucket), max(high), min(low), last(close, bucket)
  FROM price_ohlc_1m
  WHERE bucket >= ${from} AND bucket < ${to}
  GROUP BY 1, 2
  ON CONFLICT (token_id, bucket) DO UPDATE
    SET high  = GREATEST(price_ohlc_1h.high, EXCLUDED.high),
        low   = LEAST(price_ohlc_1h.low,  EXCLUDED.low),
        close = EXCLUDED.close`;

export const rollup1mJob: JobDef = {
  name: 'rollup-1m',
  everyMs: MIN,
  run: (ctx) => runRollup(ctx, 'rollup:1m:watermark', MIN, 5 * MIN, sql1m),
};

export const rollup1hJob: JobDef = {
  name: 'rollup-1h',
  everyMs: HOUR,
  run: (ctx) => runRollup(ctx, 'rollup:1h:watermark', HOUR, 2 * HOUR, sql1h),
};
