import { describe, expect, it } from 'vitest';
import { nyseCalendar } from './phase.ts';

const at = (iso: string) => nyseCalendar(new Date(iso));

describe('nyseCalendar (America/New_York, E1: M1 = 24/5)', () => {
  it('Wochenendfenster = Fr 20:00 ET bis So 20:00 ET (E1), nach New-Yorker Zeit, nicht UTC', () => {
    expect(at('2026-09-05T15:00:00Z').tradingDay).toBe(false); // Samstag
    expect(at('2026-09-06T15:00:00Z').tradingDay).toBe(false); // Sonntag mittags
    expect(at('2026-09-04T23:59:00Z').tradingDay).toBe(true); // Fr 4.9. 19:59 ET — Post-Market läuft noch
    expect(at('2026-09-05T00:00:00Z').tradingDay).toBe(false); // Fr 4.9. 20:00 ET — Wochenende beginnt
    expect(at('2026-09-05T03:30:00Z').tradingDay).toBe(false); // Fr 4.9. 23:30 ET (UTC schon Samstag) — zu
    expect(at('2026-09-05T03:30:00Z').nyDate).toBe('2026-09-04');
    expect(at('2026-09-06T23:59:00Z').tradingDay).toBe(false); // So 6.9. 19:59 ET — noch zu
    expect(at('2026-09-07T00:00:00Z').tradingDay).toBe(false); // So 6.9. 20:00 ET — Overnight ab hier, ABER 7.9. ist Labor Day
    expect(at('2026-09-14T00:00:00Z').tradingDay).toBe(true); // So 13.9. 20:00 ET — Overnight-Session startet
    expect(at('2026-09-14T03:30:00Z').tradingDay).toBe(true); // So 13.9. 23:30 ET (UTC schon Montag) — offen
  });

  it('NYSE-Feiertage 2026 sind zu, normale Wochentage offen', () => {
    expect(at('2026-09-07T15:00:00Z').tradingDay).toBe(false); // Labor Day
    expect(at('2026-12-25T15:00:00Z').tradingDay).toBe(false); // Weihnachten
    expect(at('2026-09-07T15:00:00Z').rth).toBe(false);
    expect(at('2026-09-08T15:00:00Z').tradingDay).toBe(true); // Dienstag
  });

  it('RTH 09:30–16:00 ET über die DST-Grenze im März (8.3.2026)', () => {
    // Fr 6.3. = EST (UTC−5): 13:30Z = 08:30 ET (vor RTH), 14:30Z = 09:30 ET
    expect(at('2026-03-06T13:30:00Z').rth).toBe(false);
    expect(at('2026-03-06T14:30:00Z').rth).toBe(true);
    // Mo 9.3. = EDT (UTC−4): 13:30Z = 09:30 ET
    expect(at('2026-03-09T13:29:00Z').rth).toBe(false);
    expect(at('2026-03-09T13:30:00Z').rth).toBe(true);
    expect(at('2026-03-09T19:59:00Z').rth).toBe(true); // 15:59 ET
    expect(at('2026-03-09T20:00:00Z').rth).toBe(false); // 16:00 ET — Schluss, Markt bleibt 'open' (24/5)
    expect(at('2026-03-09T20:00:00Z').tradingDay).toBe(true);
  });

  it('RTH über die DST-Grenze im November (1.11.2026)', () => {
    expect(at('2026-10-30T13:30:00Z').rth).toBe(true); // Fr 30.10. EDT 09:30
    expect(at('2026-11-02T13:30:00Z').rth).toBe(false); // Mo 2.11. EST 08:30
    expect(at('2026-11-02T14:30:00Z').rth).toBe(true); // 09:30 EST
    expect(at('2026-11-02T21:00:00Z').rth).toBe(false); // 16:00 EST
  });

  it('Frühschluss 13:00 ET am Tag nach Thanksgiving', () => {
    expect(at('2026-11-27T17:59:00Z').rth).toBe(true); // 12:59 EST
    expect(at('2026-11-27T18:00:00Z').rth).toBe(false); // 13:00 EST
  });
});
