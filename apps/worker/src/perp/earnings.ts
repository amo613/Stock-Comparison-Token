// Earnings-Override (PERP-CONCEPT Kapitel 3 Regel 9, rein und getestet): im Fenster
// T−1 15:00 ET bis T+1 10:00 ET darf nur mit max 3× eröffnet werden. Zeiten in
// New-York-Wanduhr, DST-korrekt über Intl — dieselbe Technik wie phase.ts.

/** 3× ⇒ Initial Margin 33,33 % (100000 / 3333 = 30,003 ⇒ floor 30 = 3,0×). */
export const OVERRIDE_MARGIN_BPS = 3333;

const NY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

/** Offset New York − UTC in Minuten zum gegebenen Instant (−240 EDT, −300 EST). */
const nyOffsetMinutes = (at: Date): number => {
  const p: Record<string, string> = {};
  for (const part of NY.formatToParts(at)) if (part.type !== 'literal') p[part.type] = part.value;
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute));
  return Math.round((asUtc - at.getTime()) / 60_000);
};

/** New-York-Wanduhrzeit (YYYY-MM-DD, h, m) → UTC-Instant; zweiter Durchlauf fängt DST-Kanten. */
export const nyToUtc = (date: string, hour: number, minute: number): Date => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const naive = Date.UTC(y, m - 1, d, hour, minute);
  let guess = new Date(naive - nyOffsetMinutes(new Date(naive)) * 60_000);
  guess = new Date(naive - nyOffsetMinutes(guess) * 60_000);
  return guess;
};

const shiftDate = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

export interface EarningsWindow {
  date: string;
  startTs: number; // Unix-Sekunden, T−1 15:00 ET
  endTs: number; // Unix-Sekunden, T+1 10:00 ET (exklusiv)
}

export const earningsWindow = (date: string): EarningsWindow => ({
  date,
  startTs: Math.floor(nyToUtc(shiftDate(date, -1), 15, 0).getTime() / 1000),
  endTs: Math.floor(nyToUtc(shiftDate(date, 1), 10, 0).getTime() / 1000),
});

/** Das Fenster, in dem `nowSec` liegt — oder null (kein Earnings-Termin in Reichweite). */
export const activeEarningsWindow = (nowSec: number, dates: string[]): EarningsWindow | null =>
  dates.map(earningsWindow).find((w) => nowSec >= w.startTs && nowSec < w.endTs) ?? null;

export type OverrideDecision = { action: 'set'; untilTs: number } | { action: 'clear' } | { action: 'none' };

/**
 * On-chain-Stand gegen das gewünschte Fenster: setzen, wenn (noch) nicht so gesetzt;
 * aufheben, wenn ein laufendes Override zu keinem Termin mehr passt (Kalender verschoben);
 * abgelaufene Overrides ignoriert das Programm selbst — nichts zu tun.
 */
export const decideOverride = (
  nowSec: number,
  chain: { overrideInitialMarginBps: number; overrideUntilTs: number },
  window: EarningsWindow | null,
): OverrideDecision => {
  if (window) {
    return chain.overrideInitialMarginBps === OVERRIDE_MARGIN_BPS && chain.overrideUntilTs === window.endTs
      ? { action: 'none' }
      : { action: 'set', untilTs: window.endTs };
  }
  return chain.overrideInitialMarginBps > 0 && chain.overrideUntilTs > nowSec ? { action: 'clear' } : { action: 'none' };
};
