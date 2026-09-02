// Scheduler (plan.md §6, Herzstück): Redis-Due-Queue mit Score, /price/v3 im
// Takt des RPS-Budgets, Intervall je Mint aus Aktivität × Viewer ×
// Volatilität × Marktzeit neu berechnen.
import { getPrices } from '@ssc/shared/clients/jupiter';
import type { Db } from '@ssc/shared/db/client';
import { getConfig, type AppConfig } from '@ssc/shared/db/queries/config';
import { listActiveTokens } from '@ssc/shared/db/queries/tokens';
import {
  insertPricePoints,
  upsertTokenLatest,
  type PricePointInsert,
  type TokenLatestUpsert,
} from '@ssc/shared/db/queries/writes';
import { computeIntervalMs } from '@ssc/shared/math/pricing';
import {
  DUE_QUEUE_KEY,
  SCHED_TOUCH_CHANNEL,
  activityKey,
  createRedis,
  priceChannel,
  viewersKey,
  volatilityKey,
  type PriceMessage,
} from '@ssc/shared/redis';
import type { JobCtx, LoopDef } from '../types.ts';
import type { TokenRow } from './db.ts';
import {
  VOLATILITY_TTL_S,
  decidePricing,
  parseRef,
  pipelineValues,
  refKey,
  type RefValue,
} from './signals.ts';

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted || ms <= 0) return resolve();
    const done = () => {
      clearTimeout(t);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const t = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });

// ponytail: Token-Stammdaten 60 s prozess-cachen — neue Token tauchen über den
// Sweep ohnehin erst in der Due-Queue auf; eine DB-Query pro Tick wäre Unfug.
const TOKEN_CACHE_MS = 60_000;
let tokenCache: { at: number; byMint: Map<string, TokenRow> } | null = null;
const activeByMint = async (db: Db): Promise<Map<string, TokenRow>> => {
  if (tokenCache && Date.now() - tokenCache.at < TOKEN_CACHE_MS) return tokenCache.byMint;
  const rows = await listActiveTokens(db);
  tokenCache = { at: Date.now(), byMint: new Map(rows.map((t) => [t.mint, t])) };
  return tokenCache.byMint;
};

const tick = async ({ db, redis, pub }: JobCtx, cfg: AppConfig): Promise<void> => {
  const now = Date.now();
  const batch = Math.min(cfg.sched_batch_size, 50); // /price/v3-Limit
  const due = await redis.zrangebyscore(DUE_QUEUE_KEY, 0, now, 'LIMIT', 0, batch);
  if (due.length === 0) return;

  const byMint = await activeByMint(db);
  const unknown = due.filter((m) => !byMint.has(m));
  if (unknown.length > 0) await redis.zrem(DUE_QUEUE_KEY, ...unknown); // inaktive/fremde Mints raus
  const known = due.filter((m) => byMint.has(m));
  if (known.length === 0) return;

  const prices = await getPrices(known);

  // Reads je Mint: activity-Hash, Viewer-/Vol-Key; je Underlying: Referenz.
  const rp = redis.pipeline();
  for (const m of known) rp.hgetall(activityKey(m));
  for (const m of known) rp.exists(viewersKey(m));
  for (const m of known) rp.exists(volatilityKey(m));
  const uids = [
    ...new Set(known.map((m) => byMint.get(m)?.underlyingId).filter((x): x is number => x != null)),
  ];
  for (const id of uids) rp.get(refKey(id));
  const vals = pipelineValues(await rp.exec());
  const n = known.length;
  const refByUid = new Map<number, RefValue | null>();
  uids.forEach((id, i) => refByUid.set(id, parseRef(vals[3 * n + i] as string | null)));

  const nowDate = new Date();
  const wp = redis.pipeline();
  const pp = pub.pipeline();
  const points: PricePointInsert[] = [];
  const latest: TokenLatestUpsert[] = [];

  for (let i = 0; i < known.length; i++) {
    const mint = known[i]!;
    const t = byMint.get(mint);
    if (!t) continue;
    const act = vals[i] as Record<string, string>;
    const viewerActive = (vals[n + i] as number) === 1;
    const volKeyActive = (vals[2 * n + i] as number) === 1;
    const lastPrice = act.lastPrice != null ? Number(act.lastPrice) : null;
    const tradersEma = act.traders != null ? Number(act.traders) : 0;
    const ref = t.underlyingId != null ? (refByUid.get(t.underlyingId) ?? null) : null;
    const p = prices[mint];

    const d = decidePricing({
      usdPrice: p?.usdPrice,
      multiplier: Number(t.sharesMultiplier),
      usdPriceIsScaled: cfg.usdprice_is_scaled === 1,
      lastPrice,
      triggerBps: cfg.volatility_trigger_bps,
      ref,
      staleMaxAgeMin: cfg.stale_ref_max_age_min,
      now: nowDate,
    });

    const intervalMs = computeIntervalMs({
      baseMs: cfg.sched_base_interval_ms,
      minMs: cfg.sched_min_interval_ms,
      tradersEma,
      viewerActive,
      viewerFactor: cfg.viewer_factor,
      volatilityActive: volKeyActive || d.volatile,
      marketOpen: !d.refStale,
      tradability: t.tradability, // Hebel 1: tote Token selten pollen
    });
    wp.zadd(DUE_QUEUE_KEY, now + intervalMs, mint);

    if (d.raw == null) continue; // /price/v3 ohne Preis: nichts erfinden, nur neu einplanen

    wp.hset(activityKey(mint), 'lastPrice', String(d.raw));
    if (d.volatile) wp.set(volatilityKey(mint), '1', 'EX', VOLATILITY_TTL_S);

    if (d.changed) {
      points.push({ tokenId: t.id, ts: nowDate, price: d.raw, blockId: p?.blockId ?? null });
    }
    latest.push({
      tokenId: t.id,
      price: d.raw,
      priceScaled: d.priceScaled,
      refPrice: d.refPrice,
      refIsStale: d.refStale,
      fairValue: d.fairValue,
      spreadVsFairBps: d.spread == null ? null : Math.round(d.spread),
      priceBlockId: p?.blockId ?? null,
      change24hPct: p?.priceChange24h ?? null,
    });

    const symbol = t.symbol ?? mint;
    const msg: PriceMessage = {
      mint,
      symbol,
      price: d.raw,
      priceScaled: d.priceScaled,
      fairValue: d.fairValue,
      spreadBps: d.spread,
      refIsStale: d.refStale,
      refSource: ref ? (ref.source ?? 'pyth') : null,
      priceBlockId: p?.blockId ?? null,
      srcUpdatedAt: null, // /price/v3 liefert kein updatedAt — Alter kommt aus blockId
      ts: nowDate.toISOString(),
    };
    pp.publish(priceChannel(symbol), JSON.stringify(msg));
  }

  pipelineValues(await wp.exec());
  pipelineValues(await pp.exec());
  await Promise.all([insertPricePoints(db, points), upsertTokenLatest(db, latest)]);
};

export const schedulerLoop: LoopDef = {
  name: 'scheduler',
  async run(ctx, signal) {
    // Eigener Subscriber (subscribte Connections können keine normalen
    // Commands): ws-fanout meldet geöffnete Seiten → Mint sofort fällig.
    const sub = createRedis();
    await sub.subscribe(SCHED_TOUCH_CHANNEL);
    sub.on('message', (_ch, mint) => {
      ctx.redis
        .zadd(DUE_QUEUE_KEY, Date.now(), mint)
        .catch((err) => console.error('[scheduler] touch zadd failed:', err));
    });

    try {
      while (!signal.aborted) {
        const started = Date.now();
        const cfg = await getConfig(ctx.db);
        // Takt = 1000 / (sched_rps_budget_x100 / 100) ms zwischen /price/v3-Calls
        const tickMs = Math.round(100_000 / cfg.sched_rps_budget_x100);
        try {
          await tick(ctx, cfg);
        } catch (err) {
          // transienter API-/DB-Fehler killt nicht den Worker — nächster Tick probiert erneut
          console.error('[scheduler] tick failed:', err);
        }
        await sleep(tickMs - (Date.now() - started), signal);
      }
    } finally {
      sub.disconnect();
    }
  },
};
