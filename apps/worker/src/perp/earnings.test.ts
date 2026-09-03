import { describe, expect, it } from 'vitest';
import { activeEarningsWindow, decideOverride, earningsWindow, nyToUtc, OVERRIDE_MARGIN_BPS } from './earnings.ts';

describe('nyToUtc', () => {
  it('rechnet New-York-Wanduhr DST-korrekt nach UTC', () => {
    expect(nyToUtc('2026-10-21', 15, 0).toISOString()).toBe('2026-10-21T19:00:00.000Z'); // EDT −4
    expect(nyToUtc('2026-12-15', 15, 0).toISOString()).toBe('2026-12-15T20:00:00.000Z'); // EST −5
    expect(nyToUtc('2026-11-01', 1, 30).toISOString()).toBe('2026-11-01T05:30:00.000Z'); // DST-Ende-Tag, vor dem Umstellen
  });
});

describe('earningsWindow', () => {
  it('T−1 15:00 ET bis T+1 10:00 ET', () => {
    const w = earningsWindow('2026-10-21');
    expect(new Date(w.startTs * 1000).toISOString()).toBe('2026-10-20T19:00:00.000Z');
    expect(new Date(w.endTs * 1000).toISOString()).toBe('2026-10-22T14:00:00.000Z');
  });

  it('findet das Fenster, in dem jetzt liegt — ETF ohne Termine ⇒ null', () => {
    const inside = Math.floor(Date.parse('2026-10-21T13:00:00Z') / 1000);
    expect(activeEarningsWindow(inside, ['2026-07-22', '2026-10-21'])?.date).toBe('2026-10-21');
    expect(activeEarningsWindow(inside, [])).toBeNull();
    expect(activeEarningsWindow(Math.floor(Date.parse('2026-10-22T14:00:00Z') / 1000), ['2026-10-21'])).toBeNull(); // Ende exklusiv
  });
});

describe('decideOverride', () => {
  const w = earningsWindow('2026-10-21');
  const now = w.startTs + 60;
  it('setzt im Fenster, wenn on-chain (noch) nichts oder etwas anderes steht', () => {
    expect(decideOverride(now, { overrideInitialMarginBps: 0, overrideUntilTs: 0 }, w)).toEqual({ action: 'set', untilTs: w.endTs });
    expect(decideOverride(now, { overrideInitialMarginBps: OVERRIDE_MARGIN_BPS, overrideUntilTs: w.endTs - 3600 }, w)).toEqual({ action: 'set', untilTs: w.endTs });
    expect(decideOverride(now, { overrideInitialMarginBps: OVERRIDE_MARGIN_BPS, overrideUntilTs: w.endTs }, w)).toEqual({ action: 'none' });
  });
  it('hebt ein laufendes Override auf, wenn kein Termin mehr passt; abgelaufene lässt es liegen', () => {
    expect(decideOverride(now, { overrideInitialMarginBps: OVERRIDE_MARGIN_BPS, overrideUntilTs: now + 3600 }, null)).toEqual({ action: 'clear' });
    expect(decideOverride(now, { overrideInitialMarginBps: OVERRIDE_MARGIN_BPS, overrideUntilTs: now - 1 }, null)).toEqual({ action: 'none' });
    expect(decideOverride(now, { overrideInitialMarginBps: 0, overrideUntilTs: 0 }, null)).toEqual({ action: 'none' });
  });
});
