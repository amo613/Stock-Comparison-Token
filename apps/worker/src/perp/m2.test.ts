import { describe, expect, it } from 'vitest';
import { PERP_QUALITY } from '@ssc/shared/redis';
import type { RefValue } from '../pricing/signals.ts';
import {
  computeM2,
  EMPTY_M2_STATE,
  ewmaStep,
  m2QuoteDue,
  m2QuoteFromOrders,
  median,
  parseM2State,
  sellAmountBaseUnits,
  type M2Quote,
  type M2State,
} from './m2.ts';

const now = new Date('2026-09-08T14:00:00Z');
const ago = (s: number) => new Date(now.getTime() - s * 1000).toISOString();
const ref: RefValue = { price: 100, publishTime: now.toISOString(), stale: false, source: 'pyth' };
const quote = (buyScaled: number, sellScaled: number): M2Quote => ({
  buyOutAmount: '0',
  sellInAmount: '0',
  sellOutAmount: '0',
  buyRaw: buyScaled,
  sellRaw: sellScaled,
  buyScaled,
  sellScaled,
});
const base = {
  ref,
  refStale: false,
  tradability: 'liquid',
  maxLeverageOpenX10: 20,
  maxLeverageClosedX10: 20,
  now,
};
const stateAt = (over: Partial<M2State>): M2State => ({ ...EMPTY_M2_STATE, ...over });

describe('computeM2 (K6-Pipeline, Offset-Index)', () => {
  it('Offset-Semantik: exec-Mid 64 bp unter fair ⇒ Index 9936', () => {
    const { tick, state } = computeM2({ ...base, state: EMPTY_M2_STATE, quote: quote(99.4, 99.32) });
    expect(tick?.index).toBeCloseTo(9936, 6);
    expect(tick?.phase).toBe('open');
    expect(tick?.quality).toBe(0);
    expect(tick?.conf).toBeCloseTo(4, 6); // halber exec-Spread: (99.4−99.32)/2 = 4 bp
    expect(tick?.leverageMaxX10).toBe(20);
    expect(state.raws).toHaveLength(1);
    expect(state.lastQuoteAt).toBe(now.toISOString());
    expect(state.index).toBeCloseTo(9936, 6);
  });

  it('Median der letzten 3 Roh-Werte filtert eine einzelne schlechte Runde', () => {
    const state = stateAt({
      raws: [9936, 10500],
      ewma: 9936,
      ewmaAt: ago(600), // dt = τ ⇒ EWMA folgt dem Median voll
      index: 9936,
      conf: 4,
      lastQuoteAt: ago(60),
      lastAttemptAt: ago(60),
    });
    const { tick, state: next } = computeM2({ ...base, state, quote: quote(99.44, 99.36) }); // raw 9940
    expect(next.raws).toHaveLength(3);
    expect(tick?.index).toBeCloseTo(9940, 6); // Median(9936, 10500, 9940) = 9940 — der 10500er zählt nicht
    expect(tick?.quality).toBe(0); // 4 bp Bewegung ⇒ kein Clamp
  });

  it('EWMA τ = 10 min: bei 60 s Abstand ein 10-%-Schritt Richtung Median', () => {
    const state = stateAt({
      raws: [10100, 10100],
      ewma: 10000,
      ewmaAt: ago(60),
      index: 10000,
      conf: 0,
      lastQuoteAt: ago(60),
      lastAttemptAt: ago(60),
    });
    expect(computeM2({ ...base, state, quote: quote(101, 101) }).tick?.index).toBeCloseTo(10010, 6);
  });

  it('Clamp ±250 bp je Update gegen den vorherigen Index + Flag CLAMPED', () => {
    const state = stateAt({
      raws: [10900, 10900],
      ewma: 10000,
      ewmaAt: ago(600),
      index: 10000,
      conf: 0,
      lastQuoteAt: ago(60),
      lastAttemptAt: ago(60),
    });
    const { tick } = computeM2({ ...base, state, quote: quote(109, 109) }); // Median 10900 ⇒ EWMA 10900 ⇒ Clamp
    expect(tick?.index).toBe(10250);
    expect(tick?.quality).toBe(PERP_QUALITY.CLAMPED);
    expect(tick?.phase).toBe('open');
  });

  it('Hard-Band ±2500 bp ⇒ halted (auch der geclampte Wert zählt)', () => {
    const state = stateAt({
      raws: [13000, 13000],
      ewma: 12400,
      ewmaAt: ago(600),
      index: 12400,
      conf: 0,
      lastQuoteAt: ago(60),
      lastAttemptAt: ago(60),
    });
    const { tick } = computeM2({ ...base, state, quote: quote(130, 130) }); // ⇒ 12650 > 12500
    expect(tick?.index).toBe(12650);
    expect(tick?.phase).toBe('halted');
    expect(tick?.inputs.outOfBand).toBe(true);
  });

  it('Quote-Ausfall: Index halten, conf aufweiten (WIDE_CONF), nach 300 s halted', () => {
    const state = stateAt({
      raws: [9936],
      ewma: 9936,
      ewmaAt: ago(200),
      index: 9936,
      conf: 4,
      lastQuoteAt: ago(200),
      lastAttemptAt: ago(20),
    });
    const held = computeM2({ ...base, state, quote: null });
    expect(held.tick).toMatchObject({ index: 9936, phase: 'open', quality: PERP_QUALITY.WIDE_CONF });
    expect(held.tick?.conf).toBeCloseTo(4 + 140, 6); // 200 s − 60 s Kadenz = 140 bp
    expect(held.state.raws).toEqual([9936]); // nichts erfunden, Fenster unverändert

    const dead = computeM2({ ...base, state: { ...state, lastQuoteAt: ago(301) }, quote: null });
    expect(dead.tick?.phase).toBe('halted');
    expect(dead.tick?.index).toBe(9936);
  });

  it('unbekannte Basis-conf bleibt null — nie 0 als „perfekte Sicherheit" erfinden', () => {
    const state = stateAt({
      raws: [9936],
      ewma: 9936,
      ewmaAt: ago(200),
      index: 9936,
      conf: null,
      lastQuoteAt: ago(200),
      lastAttemptAt: ago(20),
    });
    const held = computeM2({ ...base, state, quote: null });
    expect(held.tick?.index).toBe(9936);
    expect(held.tick?.conf).toBeNull(); // weder 0 noch 0 + Aufweitung
    expect((held.tick?.quality ?? 0) & PERP_QUALITY.WIDE_CONF).toBeTruthy(); // Unsicherheit trotzdem sichtbar
  });

  it('ohne jeden Index (kein Zustand, keine Quote) kein Tick', () => {
    expect(computeM2({ ...base, state: EMPTY_M2_STATE, quote: null }).tick).toBeNull();
    expect(computeM2({ ...base, ref: null, state: EMPTY_M2_STATE, quote: quote(99, 99) }).tick).toBeNull();
  });

  it('Ampel ≠ liquid ⇒ AMPEL_DEGRADED; fair stale ⇒ FAIR_STALE — Markt bleibt open (24/7)', () => {
    const t = computeM2({
      ...base,
      refStale: true,
      tradability: 'illiquid',
      state: EMPTY_M2_STATE,
      quote: quote(99.4, 99.32),
    }).tick;
    expect(t?.phase).toBe('open');
    expect(t?.quality).toBe(PERP_QUALITY.FAIR_STALE | PERP_QUALITY.AMPEL_DEGRADED);
  });
});

describe('Bausteine', () => {
  it('median: 1/2/3 Werte', () => {
    expect(median([5])).toBe(5);
    expect(median([5, 7])).toBe(6);
    expect(median([9936, 10500, 9940])).toBe(9940);
  });

  it('ewmaStep: Init, Zeitgewicht, Sättigung bei dt ≥ τ', () => {
    expect(ewmaStep(null, 10, 60, 600)).toBe(10);
    expect(ewmaStep(0, 10, 60, 600)).toBeCloseTo(1);
    expect(ewmaStep(0, 10, 6000, 600)).toBe(10);
  });

  it('m2QuoteDue: Kadenz 60 s am Versuch, nicht am Erfolg', () => {
    expect(m2QuoteDue(EMPTY_M2_STATE, now)).toBe(true);
    expect(m2QuoteDue(stateAt({ lastAttemptAt: ago(30) }), now)).toBe(false);
    expect(m2QuoteDue(stateAt({ lastAttemptAt: ago(60) }), now)).toBe(true);
  });

  it('sellAmountBaseUnits: 10k USD / roher Preis in Basiseinheiten', () => {
    expect(sellAmountBaseUnits(250, 8)).toBe('4000000000'); // 40 Token
    expect(sellAmountBaseUnits(0, 8)).toBeNull();
  });

  it('m2QuoteFromOrders: roh aus Beträgen, skaliert = roh / Multiplikator', () => {
    // buy: 10k USDC → 40 Token ⇒ 250 roh; sell: 40 Token → 9.960 USDC ⇒ 249 roh; Multiplikator 1,25
    const orders = { buyOutAmount: '4000000000', sellInAmount: '4000000000', sellOutAmount: '9960000000', decimals: 8, multiplier: 1.25 };
    const q = m2QuoteFromOrders(orders);
    expect(q?.buyRaw).toBeCloseTo(250);
    expect(q?.sellRaw).toBeCloseTo(249);
    expect(q?.buyScaled).toBeCloseTo(200);
    expect(q?.sellScaled).toBeCloseTo(199.2);
    expect(m2QuoteFromOrders({ ...orders, buyOutAmount: '0' })).toBeNull();
    expect(m2QuoteFromOrders({ ...orders, multiplier: 0 })).toBeNull();
  });

  it('parseM2State: Roundtrip, Müll ⇒ leer, inkonsistent (Index ohne Quote-Zeit) ⇒ leer', () => {
    const s = stateAt({ raws: [1, 2, 3, 4], ewma: 2, ewmaAt: ago(1), index: 2, conf: 1, lastQuoteAt: ago(1), lastAttemptAt: ago(1) });
    expect(parseM2State(JSON.stringify(s))).toEqual({ ...s, raws: [2, 3, 4] });
    expect(parseM2State('garbage')).toEqual(EMPTY_M2_STATE);
    expect(parseM2State(JSON.stringify({ index: 5 }))).toEqual(EMPTY_M2_STATE);
  });
});
