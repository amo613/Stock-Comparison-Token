// NYSE-Kalender für M1 (PERP-CONCEPT.md E1: 24/5 — Mo–Fr rund um die Uhr
// offen, Sa/So + Feiertage zu; RTH 09:30–16:00 ET ⇒ Eröffnungs-Hebel 5x,
// sonst 2x). Rein deterministisch über Intl (DST-korrekt, keine Dependency).

const NY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hourCycle: 'h23',
  weekday: 'short',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

// ponytail: Feiertage 2026 hart kodiert (Decke: 31.12.2026 — danach gelten
// Feiertage als Handelstage, der Job warnt laut). Upgrade-Pfad: config-Tabelle
// oder Regelwerk (n-ter Montag …), erst nötig, wenn das Produkt 2027 erlebt.
export const HOLIDAY_TABLE_YEAR = 2026;
const HOLIDAYS = new Set([
  '2026-01-01',
  '2026-01-19',
  '2026-02-16',
  '2026-04-03',
  '2026-05-25',
  '2026-06-19',
  '2026-07-03',
  '2026-09-07',
  '2026-11-26',
  '2026-12-25',
]);
/** Frühschluss 13:00 ET (Tag nach Thanksgiving, Heiligabend) — RTH endet früher. */
const EARLY_CLOSE = new Set(['2026-11-27', '2026-12-24']);

export interface CalendarPhase {
  /** Handelstag (Mo–Fr, kein Feiertag) — M1 ist dann 24 h 'open' */
  tradingDay: boolean;
  /** Regular Trading Hours 09:30–16:00 ET (13:00 an Frühschluss-Tagen) */
  rth: boolean;
  /** Datum in New York (YYYY-MM-DD) — für inputs/Debug */
  nyDate: string;
}

export const nyseCalendar = (now: Date): CalendarPhase => {
  const p: Record<string, string> = {};
  for (const part of NY.formatToParts(now)) if (part.type !== 'literal') p[part.type] = part.value;
  const nyDate = `${p.year}-${p.month}-${p.day}`;
  const minutes = (Number(p.hour) % 24) * 60 + Number(p.minute);
  // E1 / PERP-CONCEPT Kap. 2 §4.3: Wochenendfenster = Fr 20:00 ET (Ende
  // Post-Market) bis So 20:00 ET (Start Overnight-Session) — nicht der
  // Kalendertag. Dazwischen ist M1 'closed', nicht bloß 'halted'.
  const after20 = minutes >= 20 * 60;
  const weekend =
    p.weekday === 'Sat' || (p.weekday === 'Fri' && after20) || (p.weekday === 'Sun' && !after20);
  // Ab 20:00 ET läuft die Overnight-Session des FOLGETAGS — ist der ein
  // Feiertag (z. B. So-Abend vor Labor Day), bleibt zu.
  const [y, m, d] = nyDate.split('-').map(Number) as [number, number, number];
  const nextNyDate = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  const holiday = after20 ? HOLIDAYS.has(nextNyDate) : HOLIDAYS.has(nyDate);
  const tradingDay = !weekend && !holiday;
  const close = EARLY_CLOSE.has(nyDate) ? 13 * 60 : 16 * 60;
  return { tradingDay, rth: tradingDay && minutes >= 9 * 60 + 30 && minutes < close, nyDate };
};
