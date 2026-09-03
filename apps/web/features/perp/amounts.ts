// Betragseingaben (USDC, Anteile) ↔ e6-bigint — rein, getestet. Keine Floats
// im Rechenpfad: der Text wird ziffernweise in Mikro-Einheiten zerlegt.

/** "250", "250.5", "1,000.25" → 250000000n … ; null bei leer/ungültig/negativ. */
export const parseE6 = (text: string): bigint | null => {
  const clean = text.replace(/[,\s_]/g, '');
  if (!/^\d*(\.\d*)?$/.test(clean) || clean === '' || clean === '.') return null;
  const [whole = '', frac = ''] = clean.split('.');
  if (frac.length > 6) return null;
  return BigInt(whole || '0') * 1_000_000n + BigInt((frac + '000000').slice(0, 6));
};

/** e6-bigint → Anzeige mit bis zu `digits` Nachkommastellen (abgeschnitten, nie gerundet nach oben). */
export const fmtE6 = (v: bigint | string | null | undefined, digits = 2): string => {
  if (v == null) return '—';
  const n = typeof v === 'string' ? BigInt(v) : v;
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, '0').slice(0, digits);
  const wholeStr = whole.toLocaleString('en-US');
  return `${neg ? '-' : ''}${wholeStr}${digits > 0 ? `.${frac}` : ''}`;
};

/** e6 → Number (nur für Anzeige/Prozente, nie für Rechenpfade). */
export const e6ToNumber = (v: bigint | string): number => Number(typeof v === 'string' ? BigInt(v) : v) / 1e6;

/** Relative Distanz zweier e6-Preise in Prozent (z. B. Abstand zum Liquidationspreis). */
export const pctDistance = (from: bigint, to: bigint): number | null =>
  from <= 0n ? null : (Number(to - from) / Number(from)) * 100;
