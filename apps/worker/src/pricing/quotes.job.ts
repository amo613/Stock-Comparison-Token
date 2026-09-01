// Ausführbare Quotes 1k/10k/100k (plan.md §6): Token mit Viewern zuerst, dann
// Top-N nach Aktivität — im Rest des RPS-Budgets.
import { and, eq, inArray } from 'drizzle-orm';
import { ultraOrder } from '@ssc/shared/clients/jupiter';
import { getConfig, CONFIG_DEFAULTS } from '@ssc/shared/db/queries/config';
import { upsertTokenLatest, type TokenLatestUpsert } from '@ssc/shared/db/queries/writes';
import { quote, token } from '@ssc/shared/db/schema';
import { quoteKey } from '@ssc/shared/redis';
import type { JobDef } from '../types.ts';
import { topTokensByTraders, type TokenRow } from './db.ts';
import { viewerMints } from './signals.ts';

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const USDC_DECIMALS = 6;
export const QUOTE_SIZES = [1000, 10_000, 100_000] as const;
const CURSOR_KEY = 'quotes:rr'; // Round-Robin-Position in der Top-N-Liste

/** exec_price roh = sizeUsd / (outAmount / 10^decimals); null statt erfundener Werte. */
export const execPriceFromOrder = (
  sizeUsd: number,
  outAmount: string,
  decimals: number,
): number | null => {
  const tokens = Number(outAmount) / 10 ** decimals;
  return Number.isFinite(tokens) && tokens > 0 ? sizeUsd / tokens : null;
};

export interface QuoteCall {
  mint: string;
  sizeUsd: number;
}

/**
 * Call-Plan: Viewer-Mints zuerst, je Token die Sizes aufsteigend (kleinste
 * zuerst), dann Top-N ab Cursor. Der Cursor rückt nur über voll bediente
 * Top-N-Einträge vor, damit über mehrere Läufe alle Top-N drankommen.
 */
export const planQuoteCalls = (i: {
  viewerMints: string[];
  topMints: string[];
  cursor: number;
  maxCalls: number;
  sizes?: readonly number[];
}): { calls: QuoteCall[]; nextCursor: number } => {
  const sizes = i.sizes ?? QUOTE_SIZES;
  const nTop = i.topMints.length;
  const rotated =
    nTop > 0 ? i.topMints.map((_, k) => i.topMints[(((i.cursor % nTop) + nTop) % nTop + k) % nTop]!) : [];
  const seen = new Set<string>();
  const candidates = [...i.viewerMints, ...rotated].filter(
    (m) => !seen.has(m) && (seen.add(m), true),
  );

  const calls: QuoteCall[] = [];
  const fullyServed = new Set<string>();
  for (const mint of candidates) {
    let count = 0;
    for (const sizeUsd of sizes) {
      if (calls.length >= i.maxCalls) break;
      calls.push({ mint, sizeUsd });
      count++;
    }
    if (count === sizes.length) fullyServed.add(mint);
    if (calls.length >= i.maxCalls) break;
  }

  let advance = 0;
  for (const m of rotated) {
    if (!fullyServed.has(m)) break;
    advance++;
  }
  return { calls, nextCursor: nTop > 0 ? (i.cursor + advance) % nTop : 0 };
};

export const quotesJob: JobDef = {
  name: 'quotes',
  everyMs: (cfg) => (cfg.quote_interval_s ?? CONFIG_DEFAULTS.quote_interval_s) * 1000,
  async run({ db, redis }) {
    const cfg = await getConfig(db);
    // ponytail: Rest-RPS-Budget des Free-Tiers (~0,25 RPS neben Sweep+Scheduler)
    // => floor(quote_interval_s × 0,25) Ultra-Calls pro Lauf. Bei 15 s sind das 3;
    // ein voller Top-25-Zyklus dauert damit Minuten. Upgrade-Pfad: Developer-Plan
    // (10 RPS) + quote_interval_s/sched_rps_budget in config hochdrehen.
    const maxCalls = Math.floor(cfg.quote_interval_s * 0.25);
    if (maxCalls < 1) return;

    const vMints = await viewerMints(redis);
    const [viewerRows, topRows] = await Promise.all([
      vMints.length > 0
        ? db
            .select()
            .from(token)
            .where(
              and(
                inArray(token.mint, vMints),
                eq(token.isActive, true),
                eq(token.mappingConfirmed, true),
              ),
            )
        : Promise.resolve([] as TokenRow[]),
      topTokensByTraders(db, cfg.quote_top_n),
    ]);
    const byMint = new Map<string, TokenRow>();
    for (const r of [...viewerRows, ...topRows]) byMint.set(r.mint, r);
    if (byMint.size === 0) return;

    const cursorRaw = await redis.get(CURSOR_KEY);
    const parsedCursor = Number(cursorRaw);
    const { calls, nextCursor } = planQuoteCalls({
      viewerMints: viewerRows.map((r) => r.mint),
      topMints: topRows.map((r) => r.mint),
      cursor: Number.isInteger(parsedCursor) && parsedCursor >= 0 ? parsedCursor : 0,
      maxCalls,
    });

    const now = new Date();
    const quoteRows: (typeof quote.$inferInsert)[] = [];
    const latestByToken = new Map<number, TokenLatestUpsert>();

    for (const call of calls) {
      const t = byMint.get(call.mint);
      if (!t) continue;
      try {
        // OHNE taker => Ultra liefert nur den Quote (USDC -> Token, buy-Seite)
        const order = await ultraOrder({
          inputMint: USDC_MINT,
          outputMint: call.mint,
          amount: String(call.sizeUsd * 10 ** USDC_DECIMALS),
        });
        const px = execPriceFromOrder(call.sizeUsd, order.outAmount, t.decimals);
        if (px == null) continue; // outAmount 0/Unfug: kein Preis, nichts erfinden
        const impactNum = order.priceImpactPct != null ? Number(order.priceImpactPct) : NaN;
        const impact = Number.isFinite(impactNum) ? Math.round(impactNum * 100) : null;

        quoteRows.push({
          ts: now,
          tokenId: t.id,
          side: 'buy',
          sizeUsd: call.sizeUsd,
          execPrice: String(px),
          priceImpactBps: impact,
          route: order.routePlan ?? null,
        });
        await redis.set(
          quoteKey(call.mint, 'buy', call.sizeUsd),
          JSON.stringify({ execPrice: px, priceImpactBps: impact, ts: now.toISOString() }),
          'EX',
          cfg.quote_interval_s * 2,
        );
        const row = latestByToken.get(t.id) ?? { tokenId: t.id };
        if (call.sizeUsd === 1000) row.execPrice1k = px;
        else if (call.sizeUsd === 10_000) row.execPrice10k = px;
        else if (call.sizeUsd === 100_000) row.execPrice100k = px;
        latestByToken.set(t.id, row);
      } catch (err) {
        // ein toter Wrapper (z.B. keine Route) bricht nicht den ganzen Lauf ab
        console.error(`[quotes] ultra order ${t.symbol ?? call.mint} $${call.sizeUsd} failed:`, err);
      }
    }

    await redis.set(CURSOR_KEY, String(nextCursor));
    if (quoteRows.length > 0) await db.insert(quote).values(quoteRows).onConflictDoNothing();
    await upsertTokenLatest(db, [...latestByToken.values()]);
  },
};
