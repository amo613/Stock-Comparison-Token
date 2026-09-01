// Zahlen-/Zeit-Formatierung — deutsche Locale, ehrlich (null => '—', nie 0).

const nf = (opts: Intl.NumberFormatOptions) => new Intl.NumberFormat('de-DE', opts);

const usd2 = nf({ style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const usdCompact = nf({
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const plain = nf({ maximumFractionDigits: 2 });
const compact = nf({ notation: 'compact', maximumFractionDigits: 1 });

const toNum = (v: number | string | null | undefined): number | null => {
  if (v == null) return null;
  const n = typeof v === 'string' ? Number(v) : v;
  return Number.isFinite(n) ? n : null;
};

export const fmtUsd = (v: number | string | null | undefined): string => {
  const n = toNum(v);
  return n == null ? '—' : usd2.format(n);
};

export const fmtUsdCompact = (v: number | string | null | undefined): string => {
  const n = toNum(v);
  return n == null ? '—' : usdCompact.format(n);
};

export const fmtNum = (v: number | string | null | undefined): string => {
  const n = toNum(v);
  return n == null ? '—' : plain.format(n);
};

export const fmtCompact = (v: number | string | null | undefined): string => {
  const n = toNum(v);
  return n == null ? '—' : compact.format(n);
};

/** Spread in Basispunkten, mit Vorzeichen. null bleibt '—' (nie 0 erfinden). */
export const fmtBps = (v: number | null | undefined): string => {
  if (v == null) return '—';
  const sign = v > 0 ? '+' : '';
  return `${sign}${plain.format(v)} bp`;
};

export const bpsClass = (v: number | null | undefined): string =>
  v == null ? 'faint' : v >= 0 ? 'pos' : 'neg';

export const fmtPctSigned = (v: number | string | null | undefined): string => {
  const n = toNum(v);
  if (n == null) return '—';
  const sign = n > 0 ? '+' : '';
  return `${sign}${plain.format(n)} %`;
};

/** Relatives Alter für den Alters-Badge: "vor 3 s" / "vor 2 min" / "vor 5 h". */
export const fmtAge = (ts: Date | string | null | undefined, now = new Date()): string => {
  if (ts == null) return '—';
  const t = typeof ts === 'string' ? new Date(ts) : ts;
  const s = Math.max(0, Math.round((now.getTime() - t.getTime()) / 1000));
  if (s < 60) return `vor ${s} s`;
  if (s < 3600) return `vor ${Math.round(s / 60)} min`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} h`;
  return `vor ${Math.round(s / 86400)} d`;
};

export const AMPEL_LABEL: Record<string, string> = {
  liquid: 'Liquide',
  illiquid: 'Illiquide',
  issuer_only: 'Nur Emittent',
  dead: 'Tot',
};

export const CATEGORY_LABEL: Record<string, string> = {
  spot: 'Spot',
  leveraged: 'Gehebelt',
  pre_ipo: 'Pre-IPO',
};

/** Serienfarben je Emittent — konsistent über alle Charts/Tabellen. */
export const ISSUER_COLOR: Record<string, string> = {
  backed: '#8b7bff', // Violett (Marke) — xStocks ist der größte Katalog
  ondo: '#39c6d6', // Cyan
  backpack: '#f0b34e', // Amber
  prestocks: '#e36fd0', // Magenta
  tessera: '#7fd67f', // Grün
  shift: '#c9744d', // Kupfer
};

export const REFERENCE_COLOR = '#8a86a8'; // fairer Wert: neutral, nie Richtungsfarbe

/** Ehrliches Quellen-Label für den Referenzkurs (DESIGN.md: Ehrlichkeit = Feature Nr. 1). */
export const REF_SOURCE_LABEL: Record<string, string> = {
  pyth: 'Pyth · on-chain, live',
  finnhub: 'Finnhub · verzögert (bis ~15 min)',
};
