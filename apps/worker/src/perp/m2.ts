// M2 Konvergenz-Index (K6, Kapitel 1 Entscheidung 2): Offset-Index
// 10000 + spread_bp aus beidseitigen 10k-Exec-Quotes (nie Mid) →
// Median der letzten 3 Roh-Werte → EWMA τ=10 min → Clamp ±250 bp/Update →
// Hard-Band ±2500 bp ⇒ halted. Quote-Ausfall: halten → conf aufweiten →
// nach 300 s halted. Pur; Zustand kommt als JSON aus Redis und geht zurück.
import { PERP_QUALITY, type PerpPhase } from '@ssc/shared/redis';
import type { RefValue } from '../pricing/signals.ts';
import type { TickCore } from './tick.ts';

export const M2_OFFSET = 10_000;
export const M2_SIZE_USD = 10_000;
export const M2_QUOTE_INTERVAL_S = 60;
export const M2_STALE_S = 300;
export const M2_EWMA_TAU_S = 600;
export const M2_CLAMP_BP = 250;
export const M2_HARD_BAND_BP = 2500;
const USDC_DECIMALS = 6;
// ponytail: conf weitet sich 1 bp je Sekunde ohne frische Quote (über die
// Kadenz hinaus) — bei 300 s (Halt) also +240 bp. Heuristik, kein Messwert.
const WIDEN_BP_PER_S = 1;

export interface M2State {
  /** letzte ≤3 Roh-Offset-Indizes (älteste zuerst) — das Median-Fenster */
  raws: number[];
  ewma: number | null;
  ewmaAt: string | null; // ISO
  /** zuletzt berechneter Index (nach Clamp) — Clamp-Referenz des nächsten Updates */
  index: number | null;
  /** Basis-conf der letzten Quote-Runde (bp) */
  conf: number | null;
  lastQuoteAt: string | null; // ISO, letzte erfolgreiche Runde (Staleness)
  lastAttemptAt: string | null; // ISO, letzter Versuch (Kadenz, auch bei Fehler)
}

export const EMPTY_M2_STATE: M2State = {
  raws: [],
  ewma: null,
  ewmaAt: null,
  index: null,
  conf: null,
  lastQuoteAt: null,
  lastAttemptAt: null,
};

export const parseM2State = (raw: string | null): M2State => {
  if (!raw) return EMPTY_M2_STATE;
  try {
    const v = JSON.parse(raw) as Partial<M2State>;
    const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
    const iso = (x: unknown) =>
      typeof x === 'string' && Number.isFinite(Date.parse(x)) ? x : null;
    const s: M2State = {
      raws: Array.isArray(v.raws) ? v.raws.flatMap((x) => (num(x) == null ? [] : [x as number])).slice(-3) : [],
      ewma: num(v.ewma),
      ewmaAt: iso(v.ewmaAt),
      index: num(v.index),
      conf: num(v.conf),
      lastQuoteAt: iso(v.lastQuoteAt),
      lastAttemptAt: iso(v.lastAttemptAt),
    };
    return s.index != null && s.lastQuoteAt == null ? EMPTY_M2_STATE : s;
  } catch {
    return EMPTY_M2_STATE;
  }
};

/** Quote-Kadenz hängt am VERSUCH, nicht am Erfolg — ein Fehler kostet kein Extra-Budget. */
export const m2QuoteDue = (state: M2State, now: Date): boolean =>
  state.lastAttemptAt == null ||
  !(now.getTime() - Date.parse(state.lastAttemptAt) < M2_QUOTE_INTERVAL_S * 1000);

// ---------------------------------------------------------------------------
// Quote-Helfer (Ultra order → Preise)
// ---------------------------------------------------------------------------

export interface M2Quote {
  buyOutAmount: string; // Token-Basiseinheiten für 10k USDC
  sellInAmount: string; // verkaufte Token-Basiseinheiten
  sellOutAmount: string; // erhaltene USDC-Basiseinheiten
  buyRaw: number; // USD je rohem Token
  sellRaw: number;
  buyScaled: number; // roh / Multiplikator — Aktienkurs-Einheit (vergleichbar mit ref.price)
  sellScaled: number;
}

/** Sell-Seite: Tokenmenge für 10k USD zum rohen Preis, in Basiseinheiten. */
export const sellAmountBaseUnits = (rawPrice: number, decimals: number): string | null =>
  rawPrice > 0 ? String(Math.round((M2_SIZE_USD / rawPrice) * 10 ** decimals)) : null;

/** null bei outAmount 0/Unfug oder kaputtem Multiplikator — nichts erfinden. */
export const m2QuoteFromOrders = (i: {
  buyOutAmount: string;
  sellInAmount: string;
  sellOutAmount: string;
  decimals: number;
  multiplier: number;
}): M2Quote | null => {
  const buyTokens = Number(i.buyOutAmount) / 10 ** i.decimals;
  const sellTokens = Number(i.sellInAmount) / 10 ** i.decimals;
  const sellUsd = Number(i.sellOutAmount) / 10 ** USDC_DECIMALS;
  if (!(buyTokens > 0) || !(sellTokens > 0) || !(sellUsd > 0) || !(i.multiplier > 0)) return null;
  const buyRaw = M2_SIZE_USD / buyTokens;
  const sellRaw = sellUsd / sellTokens;
  return {
    buyOutAmount: i.buyOutAmount,
    sellInAmount: i.sellInAmount,
    sellOutAmount: i.sellOutAmount,
    buyRaw,
    sellRaw,
    buyScaled: buyRaw / i.multiplier,
    sellScaled: sellRaw / i.multiplier,
  };
};

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

export const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/** Zeitbasierte EWMA wie on-chain (Kapitel 2 §1.2): ewma += (x − ewma) · min(1, dt/τ). */
export const ewmaStep = (prev: number | null, x: number, dtS: number, tauS: number): number =>
  prev == null ? x : prev + (x - prev) * Math.min(1, Math.max(0, dtS) / tauS);

export interface M2Input {
  state: M2State;
  /** null = keine neue Quote in diesem Tick (nicht fällig, fehlgeschlagen oder keine Referenz) */
  quote: M2Quote | null;
  ref: RefValue | null;
  refStale: boolean;
  tradability: string;
  maxLeverageOpenX10: number;
  maxLeverageClosedX10: number;
  now: Date;
}

export const computeM2 = (i: M2Input): { tick: TickCore | null; state: M2State } => {
  const nowMs = i.now.getTime();
  const nowIso = i.now.toISOString();
  const s: M2State = { ...i.state, raws: [...i.state.raws] };
  let clamped = false;
  let round: Record<string, unknown> | null = null;

  if (i.quote && i.ref && i.ref.price > 0) {
    const execMid = (i.quote.buyScaled + i.quote.sellScaled) / 2;
    const spreadBp = (execMid / i.ref.price - 1) * 10_000;
    const raw = M2_OFFSET + spreadBp;
    s.raws = [...s.raws, raw].slice(-3);
    const med = median(s.raws);
    const dtS = s.ewmaAt == null ? 0 : (nowMs - Date.parse(s.ewmaAt)) / 1000;
    const ewma = ewmaStep(s.ewma, med, dtS, M2_EWMA_TAU_S);
    let index = ewma;
    if (s.index != null && Math.abs(index - s.index) > M2_CLAMP_BP) {
      index = s.index + Math.sign(index - s.index) * M2_CLAMP_BP;
      clamped = true;
    }
    const halfExecSpreadBp =
      ((Math.abs(i.quote.buyScaled - i.quote.sellScaled) / 2) / i.ref.price) * 10_000;
    const dispersionBp = (Math.max(...s.raws) - Math.min(...s.raws)) / 2;
    round = { execMid, spreadBp, raw, median: med, dtS, ewma, prevIndex: s.index, clamped, halfExecSpreadBp, dispersionBp };
    s.ewma = ewma;
    s.ewmaAt = nowIso;
    s.index = index;
    s.conf = Math.max(halfExecSpreadBp, dispersionBp);
    s.lastQuoteAt = nowIso;
  }
  if (s.index == null || s.lastQuoteAt == null) return { tick: null, state: s };

  const quoteAgeS = (nowMs - Date.parse(s.lastQuoteAt)) / 1000;
  const widened = quoteAgeS > M2_QUOTE_INTERVAL_S;
  // Unbekannte Basis-conf bleibt null (nie 0 = „perfekte Sicherheit" erfinden);
  // die Aufweitung greift nur auf eine bekannte Basis.
  const conf =
    s.conf == null ? null : s.conf + (widened ? (quoteAgeS - M2_QUOTE_INTERVAL_S) * WIDEN_BP_PER_S : 0);
  const outOfBand = Math.abs(s.index - M2_OFFSET) > M2_HARD_BAND_BP;
  const phase: PerpPhase = quoteAgeS > M2_STALE_S || outOfBand ? 'halted' : 'open';
  const quality =
    (i.refStale ? PERP_QUALITY.FAIR_STALE : 0) |
    (i.tradability !== 'liquid' ? PERP_QUALITY.AMPEL_DEGRADED : 0) |
    (widened ? PERP_QUALITY.WIDE_CONF : 0) |
    (clamped ? PERP_QUALITY.CLAMPED : 0);
  return {
    tick: {
      index: s.index,
      conf,
      phase,
      quality,
      leverageMaxX10: phase === 'open' ? i.maxLeverageOpenX10 : i.maxLeverageClosedX10,
      inputs: {
        ref: i.ref
          ? { price: i.ref.price, publishTime: i.ref.publishTime, source: i.ref.source ?? 'pyth', stale: i.refStale }
          : null,
        quote: i.quote,
        round,
        raws: s.raws,
        quoteAgeS,
        tradability: i.tradability,
        outOfBand,
      },
    },
    state: s,
  };
};
