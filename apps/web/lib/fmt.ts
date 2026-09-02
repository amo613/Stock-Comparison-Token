// Zahlen-/Datums-Formatierung — en-US (UI-Sprache Englisch, Entscheidung
// 02.09.2026), ehrlich (null => '—', nie 0).

const nf = (opts: Intl.NumberFormatOptions) => new Intl.NumberFormat('en-US', opts);

const usd2 = nf({ style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const usdCompact = nf({
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const plain = nf({ maximumFractionDigits: 2 });
const compact = nf({ notation: 'compact', maximumFractionDigits: 1 });
const sol4 = nf({ maximumFractionDigits: 4 });
const dateShort = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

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

/** SOL-Saldo bis 4 Nachkommastellen (Fee-Beträge sichtbar), null bleibt '—'. */
export const fmtSol = (v: number | string | null | undefined): string => {
  const n = toNum(v);
  return n == null ? '—' : `${sol4.format(n)} SOL`;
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
  return `${sign}${plain.format(n)}%`;
};

/** Relatives Alter für den Alters-Badge: "3 s ago" / "2 min ago" / "5 h ago". */
export const fmtAge = (ts: Date | string | null | undefined, now = new Date()): string => {
  if (ts == null) return '—';
  const t = typeof ts === 'string' ? new Date(ts) : ts;
  const s = Math.max(0, Math.round((now.getTime() - t.getTime()) / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};

/** Datum kurz: "Sep 2, 2026" — eine Stelle für alle Datumsanzeigen. */
export const fmtDate = (d: Date | string | null | undefined): string => {
  if (d == null) return '—';
  const t = typeof d === 'string' ? new Date(d) : d;
  return Number.isNaN(t.getTime()) ? '—' : dateShort.format(t);
};

export const AMPEL_LABEL: Record<string, string> = {
  liquid: 'Liquid',
  illiquid: 'Illiquid',
  issuer_only: 'Issuer only',
  dead: 'Dead',
};

export const CATEGORY_LABEL: Record<string, string> = {
  spot: 'Spot',
  leveraged: 'Leveraged',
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
  finnhub: 'Finnhub · delayed (up to ~15 min)',
};
