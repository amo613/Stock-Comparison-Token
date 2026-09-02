// Perp-Index-Engine (PERP-CONCEPT.md V1, off-chain): je aktivem Markt alle
// 10 s ein Tick — M1 aus der Referenzrate (ref:<underlyingId>), M2 aus
// beidseitigen 10k-Ultra-Quotes, M3 als Wrapper-Composite aus token_latest.
// Persistenz: perp_index_point (dedupliziert + Heartbeat), Redis
// perpIndexKey + Publish auf perpChannel. IO hier, Logik in phase/m1/m2/m3.
import { and, eq } from 'drizzle-orm';
import { ultraOrder, type UltraOrderParams } from '@ssc/shared/clients/jupiter';
import type { Db } from '@ssc/shared/db/client';
import { getConfig } from '@ssc/shared/db/queries/config';
import {
  insertPerpIndexPoints,
  listActivePerpMarkets,
  type PerpMarketRow,
  type PerpMarketToken,
} from '@ssc/shared/db/queries/perp';
import { token, tokenLatest } from '@ssc/shared/db/schema';
import { perpChannel, perpIndexKey, type PerpIndexMessage } from '@ssc/shared/redis';
import { USDC_MINT } from '../pricing/quotes.job.ts';
import {
  parseRef,
  pipelineValues,
  refIsEffectivelyStale,
  refKey,
} from '../pricing/signals.ts';
import type { JobDef } from '../types.ts';
import { computeM1 } from './m1.ts';
import {
  computeM2,
  EMPTY_M2_STATE,
  m2QuoteDue,
  m2QuoteFromOrders,
  M2_SIZE_USD,
  parseM2State,
  sellAmountBaseUnits,
  type M2Quote,
  type M2State,
} from './m2.ts';
import { computeM3, type M3Source } from './m3.ts';
import { HOLIDAY_TABLE_YEAR, nyseCalendar } from './phase.ts';
import { shouldInsertTick, type TickCore, type TickKey } from './tick.ts';

/** M2-Pipeline-Zustand je Markt (intern — kein Fanout-/Web-Kontrakt). */
const m2StateKey = (marketId: number) => `perp:m2:${marketId}`;

// K7-Hook: Total-Return-Faktor je M1-Markt. V1 = 1.0 für alle; später je
// Markt gepflegt (Splits/Dividenden), dann aus perp_market/config lesen.
const ADJUSTMENT_FACTOR = 1;

// Märkte 60 s prozess-cachen — ändern sich nur per Seed/Admin.
const MARKET_CACHE_MS = 60_000;
let marketCache: { at: number; rows: PerpMarketRow[] } | null = null;
const activeMarkets = async (db: Db): Promise<PerpMarketRow[]> => {
  if (marketCache && Date.now() - marketCache.at < MARKET_CACHE_MS) return marketCache.rows;
  const rows = await listActivePerpMarkets(db);
  marketCache = { at: Date.now(), rows };
  return rows;
};

// Zuletzt in die DB geschriebene Zeile je Markt (Dedupe/Heartbeat).
// ponytail: prozesslokal — ein Neustart kostet eine Zeile extra je Markt.
// Reicht, solange genau EIN Worker den Job fährt; Upgrade: Redis-Key.
const lastRow = new Map<number, TickKey>();

// ponytail: Ultra-Calls ≥ 1,1 s auseinander — das Org-Limit (1 RPS) teilt
// sich mit Scheduler (0,7) + Quotes-Job (~0,2). Pilot: 3 Wrapper × 2 Calls
// je 60 s ≈ 0,1 RPS. Decke ≈ 5 M2-Märkte im Free-Tier; darüber
// Developer-Plan (10 RPS, Kapitel 2 O1) oder längere Kadenz.
const ULTRA_GAP_MS = 1100;
let lastUltraAt = 0;
const spacedUltraOrder = async (p: UltraOrderParams) => {
  const wait = lastUltraAt + ULTRA_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastUltraAt = Date.now();
  return ultraOrder(p);
};

/** Beide Seiten je 10k: USDC→Token (buy) und Token→USDC (sell). null bei Fehler (geloggt). */
const quoteBothSides = async (symbol: string, t: PerpMarketToken): Promise<M2Quote | null> => {
  const sellInAmount = t.price == null ? null : sellAmountBaseUnits(t.price, t.decimals);
  if (sellInAmount == null) {
    console.warn(`[perp-index] ${symbol}: kein roher Preis in token_latest — Sell-Seite nicht dimensionierbar`);
    return null;
  }
  try {
    // OHNE taker => Ultra liefert nur den Quote (kein Handel)
    const buy = await spacedUltraOrder({
      inputMint: USDC_MINT,
      outputMint: t.mint,
      amount: String(M2_SIZE_USD * 10 ** 6),
    });
    const sell = await spacedUltraOrder({
      inputMint: t.mint,
      outputMint: USDC_MINT,
      amount: sellInAmount,
    });
    const quote = m2QuoteFromOrders({
      buyOutAmount: buy.outAmount,
      sellInAmount,
      sellOutAmount: sell.outAmount,
      decimals: t.decimals,
      multiplier: t.sharesMultiplier,
    });
    if (!quote) console.warn(`[perp-index] ${symbol}: Ultra lieferte outAmount 0 — keine Quote`);
    return quote;
  } catch (err) {
    console.error(`[perp-index] ${symbol}: Ultra-Quote fehlgeschlagen:`, err);
    return null;
  }
};

/** Kandidaten des M3-Composites: aktive, bestätigte Token des Underlyings (Filter in computeM3). */
const compositeSources = async (db: Db, underlyingId: number): Promise<M3Source[]> => {
  const rows = await db
    .select({
      tokenId: token.id,
      symbol: token.symbol,
      category: token.category,
      tradability: token.tradability,
      priceScaled: tokenLatest.priceScaled,
      liquidityUsd: tokenLatest.liquidityUsd,
    })
    .from(token)
    .leftJoin(tokenLatest, eq(tokenLatest.tokenId, token.id))
    .where(
      and(
        eq(token.underlyingId, underlyingId),
        eq(token.isActive, true),
        eq(token.mappingConfirmed, true),
      ),
    );
  return rows.map((r) => ({
    ...r,
    priceScaled: r.priceScaled == null ? null : Number(r.priceScaled),
    liquidityUsd: r.liquidityUsd == null ? null : Number(r.liquidityUsd),
  }));
};

export const perpIndexJob: JobDef = {
  name: 'perp-index',
  everyMs: 10_000,
  async run({ db, redis, pub }) {
    const [cfg, markets] = await Promise.all([getConfig(db), activeMarkets(db)]);
    if (markets.length === 0) return;
    const now = new Date();
    const ts = now.toISOString();
    if (now.getUTCFullYear() > HOLIDAY_TABLE_YEAR) {
      console.warn('[perp-index] Feiertagstabelle endet 2026 — Feiertage gelten jetzt als Handelstage!');
    }
    const calendar = nyseCalendar(now);

    const underlyingIds = [...new Set(markets.map((m) => m.underlyingId))];
    const refRaw = await redis.mget(...underlyingIds.map(refKey));
    const refs = new Map(underlyingIds.map((id, i) => [id, parseRef(refRaw[i] ?? null)] as const));
    const m2Ids = markets.filter((m) => m.marketType === 'convergence').map((m) => m.id);
    const m2Raw = m2Ids.length > 0 ? await redis.mget(...m2Ids.map(m2StateKey)) : [];
    const m2States = new Map(m2Ids.map((id, i) => [id, parseM2State(m2Raw[i] ?? null)] as const));

    const ticks: { market: PerpMarketRow; core: TickCore }[] = [];
    const m2Next = new Map<number, M2State>();
    for (const market of markets) {
      const ref = refs.get(market.underlyingId) ?? null;
      const refStale = ref == null || refIsEffectivelyStale(ref, cfg.stale_ref_max_age_min, now);
      let core: TickCore | null = null;
      let why: string;
      if (market.marketType === 'index') {
        core = computeM1({
          ref,
          staleMaxAgeMin: cfg.stale_ref_max_age_min,
          calendar,
          adjustmentFactor: ADJUSTMENT_FACTOR,
          maxLeverageOpenX10: market.maxLeverageOpenX10,
          maxLeverageClosedX10: market.maxLeverageClosedX10,
          now,
        });
        why = `keine Referenz (${refKey(market.underlyingId)})`;
      } else if (market.marketType === 'convergence') {
        if (!market.token) {
          console.warn(`[perp-index] ${market.symbol}: kein Wrapper-Token (token_id) — kein Tick`);
          continue;
        }
        let state = m2States.get(market.id) ?? EMPTY_M2_STATE;
        let quote: M2Quote | null = null;
        if (m2QuoteDue(state, now)) {
          state = { ...state, lastAttemptAt: ts };
          if (ref) quote = await quoteBothSides(market.symbol, market.token);
          else console.warn(`[perp-index] ${market.symbol}: keine Referenz — Quote-Runde übersprungen`);
        }
        const r = computeM2({
          state,
          quote,
          ref,
          refStale,
          tradability: market.token.tradability,
          maxLeverageOpenX10: market.maxLeverageOpenX10,
          maxLeverageClosedX10: market.maxLeverageClosedX10,
          now,
        });
        m2Next.set(market.id, r.state);
        core = r.tick;
        why = 'noch kein Index (keine Quote/Referenz)';
      } else {
        core = computeM3({
          sources: await compositeSources(db, market.underlyingId),
          leverageMaxX10: market.maxLeverageOpenX10,
        });
        why = 'keine Ampel-liquide Quelle';
      }
      if (core) ticks.push({ market, core });
      else console.warn(`[perp-index] ${market.symbol}: ${why} — kein Tick`);
    }

    // 6 Nachkommastellen wie perp_index_point.index (numeric(20,6)) — kein
    // Float-Rauschen (355.62143000000003). EINMAL runden und denselben Wert
    // publishen, deduplizieren und persistieren (sonst driften Redis/WS,
    // Dedupe-Vergleich und DB auseinander).
    const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
    for (const t of ticks) {
      t.core.index = round6(t.core.index);
      if (t.core.conf != null) t.core.conf = round6(t.core.conf);
    }
    const messages: PerpIndexMessage[] = ticks.map(({ market, core }) => ({
      marketId: market.id,
      symbol: market.symbol,
      marketType: market.marketType,
      index: core.index,
      conf: core.conf,
      phase: core.phase,
      quality: core.quality,
      leverageMaxX10: core.leverageMaxX10,
      ts,
    }));

    // Live-Zustand zuerst (Redis), dann Historie (Neon) — eine langsame DB
    // hält den Kanal nicht auf; ein fehlgeschlagener Insert wird beim
    // nächsten Tick nachgeholt (lastRow bleibt unverändert).
    const wp = redis.pipeline();
    for (const msg of messages) wp.set(perpIndexKey(msg.marketId), JSON.stringify(msg));
    for (const [id, state] of m2Next) wp.set(m2StateKey(id), JSON.stringify(state));
    if (wp.length > 0) pipelineValues(await wp.exec());
    if (messages.length > 0) {
      const pp = pub.pipeline();
      for (const msg of messages) pp.publish(perpChannel(msg.symbol), JSON.stringify(msg));
      pipelineValues(await pp.exec());
    }

    const due = ticks.filter(({ market, core }) =>
      shouldInsertTick(lastRow.get(market.id) ?? null, { index: core.index, phase: core.phase, quality: core.quality, ts }),
    );
    await insertPerpIndexPoints(
      db,
      due.map(({ market, core }) => ({
        marketId: market.id,
        ts: now,
        index: core.index,
        conf: core.conf,
        phase: core.phase,
        quality: core.quality,
        leverageMaxX10: core.leverageMaxX10,
        inputs: core.inputs,
      })),
    );
    for (const { market, core } of due) {
      lastRow.set(market.id, { index: core.index, phase: core.phase, quality: core.quality, ts });
    }
  },
};
