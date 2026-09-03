// Pure Zuordnungs-/Einstufungslogik des Discovery-Jobs (plan.md §9).
// Kein IO — alles hier ist direkt testbar; discovery.job.ts hält das IO dünn.
import {
  currentMultiplier,
  pendingMultiplier,
  type DecodedMint,
} from '@ssc/shared/solana/multiplier';

/** Minimaler Ausschnitt des Jupiter-Tokens, den die Zuordnung braucht. */
export interface TokenInput {
  symbol: string;
  name: string;
  tags?: string[];
}

/** Minimaler Ausschnitt der issuer-Zeile, den die Zuordnung braucht. */
export interface IssuerLike {
  id: number;
  slug: string;
  name: string;
  symbolSuffix: string | null;
  mintAuthorities: string[] | null;
  redeemable: boolean | null;
}

export type MappingSource = 'jupiter_tag' | 'suffix' | 'name';
export type Category = 'spot' | 'leveraged' | 'pre_ipo';

// ---------------------------------------------------------------------------
// Shift-Hebel-Erkennung: Basis + Faktor + L/S (z.B. TSL2L, SPX3S)
// ---------------------------------------------------------------------------

export interface Leverage {
  base: string;
  factor: number;
  direction: 'long' | 'short';
}

const LEVERAGE_RE = /^([A-Z]+)(\d)([LS])$/;

export const parseLeverage = (symbol: string): Leverage | null => {
  const m = LEVERAGE_RE.exec(symbol);
  if (!m) return null;
  return { base: m[1]!, factor: Number(m[2]!), direction: m[3] === 'L' ? 'long' : 'short' };
};

// ---------------------------------------------------------------------------
// Emittenten-Zuordnung: Tag -> Suffix -> Name (plan.md §4)
// ---------------------------------------------------------------------------

/** Namens-Wörter fürs defensive Tag-Matching; 'stocks' raus (Tag jedes Tokens). */
const nameWords = (name: string): string[] =>
  name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && w !== 'stocks');

export const matchIssuer = (
  t: TokenInput,
  issuers: IssuerLike[],
): { issuer: IssuerLike; source: MappingSource } | null => {
  // 1. Emittenten-Tags (defensiv: lowercase-Tag enthält Slug oder Namens-Wort)
  for (const tag of t.tags ?? []) {
    const lower = tag.toLowerCase();
    for (const iss of issuers) {
      if (lower.includes(iss.slug) || nameWords(iss.name).some((w) => lower.includes(w))) {
        return { issuer: iss, source: 'jupiter_tag' };
      }
    }
  }
  // 2. Symbol-Suffix ('x' => backed, 'on' => ondo) — case-sensitiv, längster zuerst
  const bySuffix = issuers
    .filter((i): i is IssuerLike & { symbolSuffix: string } => !!i.symbolSuffix)
    .sort((a, b) => b.symbolSuffix.length - a.symbolSuffix.length);
  for (const iss of bySuffix) {
    if (t.symbol.length > iss.symbolSuffix.length && t.symbol.endsWith(iss.symbolSuffix)) {
      return { issuer: iss, source: 'suffix' };
    }
  }
  // 3. Namensregel (drei Backpack-Token tragen weder Tag noch Suffix)
  const nameLower = t.name.toLowerCase();
  for (const iss of issuers) {
    if (nameLower.includes(iss.slug)) return { issuer: iss, source: 'name' };
  }
  return null;
};

// ---------------------------------------------------------------------------
// Ticker/Name-Ableitung fürs Underlying
// ---------------------------------------------------------------------------

/** Ticker = Symbol ohne Emittenten-Suffix, uppercased ('AAPLx' -> 'AAPL'). */
export const deriveTicker = (symbol: string, suffix: string | null): string => {
  const base =
    suffix && symbol.length > suffix.length && symbol.endsWith(suffix)
      ? symbol.slice(0, -suffix.length)
      : symbol;
  return base.toUpperCase();
};

/** Token-Name ohne Emittenten-Beiwerk ('Apple xStock' -> 'Apple'). */
export const cleanUnderlyingName = (name: string): string => {
  const cleaned = name
    .replace(/\b(xstocks?|ondo|backpack|prestocks|tessera|tokenized(\s+(stock|equity))?)\b/gi, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || name;
};

// ---------------------------------------------------------------------------
// Gesamtzuordnung: Emittent + Kategorie + Ticker
// ---------------------------------------------------------------------------

export interface Classification {
  issuer: IssuerLike;
  source: MappingSource;
  category: Category;
  leverage: Leverage | null;
  ticker: string;
}

export const classifyToken = (t: TokenInput, issuers: IssuerLike[]): Classification | null => {
  // Shift-Hebel zuerst: Symbolmuster bestimmt Emittent UND Kategorie
  const lev = parseLeverage(t.symbol);
  if (lev) {
    const shift = issuers.find((i) => i.slug === 'shift');
    if (!shift) return null; // shift-Emittent nicht gepflegt -> Sichtung
    return { issuer: shift, source: 'suffix', category: 'leveraged', leverage: lev, ticker: lev.base };
  }
  const m = matchIssuer(t, issuers);
  if (!m) return null;
  const ticker = deriveTicker(t.symbol, m.issuer.symbolSuffix);
  // Pre-IPO nur noch über den Emittenten (PreStocks/Tessera wrappen Privatmarkt-Anteile).
  // SpaceX ist seit dem IPO am 12.06.2026 (NASDAQ: SPCX) eine normale Aktie — die frühere
  // Sonderregel für Backpacks SPCX entfiel am 03.09.2026 (Armin).
  const category: Category = m.issuer.slug === 'prestocks' || m.issuer.slug === 'tessera' ? 'pre_ipo' : 'spot';
  return { issuer: m.issuer, source: m.source, category, leverage: null, ticker };
};

// ---------------------------------------------------------------------------
// Mint-Authority-Verifikation (optional, nur wenn issuer.mint_authorities gepflegt)
// ---------------------------------------------------------------------------

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export const base58 = (bytes: Uint8Array): string => {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = '';
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = '1' + out;
  }
  return out;
};

/** Mint-Authority aus rohen Mint-Daten: COption<Pubkey> am Offset 0 (u32 + 32B). */
export const mintAuthorityFromData = (data: Uint8Array): string | null => {
  if (data.length < 36) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return view.getUint32(0, true) === 1 ? base58(data.subarray(4, 36)) : null;
};

/**
 * Verifikation greift nur, wenn die Liste gepflegt ist UND die Authority
 * lesbar war — Nicht-Prüfbarkeit ist kein Negativ-Befund.
 */
export const authorityOk = (iss: IssuerLike, authority: string | null): boolean => {
  if (!iss.mintAuthorities?.length) return true;
  if (!authority) return true;
  return iss.mintAuthorities.includes(authority);
};

// ---------------------------------------------------------------------------
// Handelbarkeits-Einstufung (plan.md §9 Schritt 5)
// ---------------------------------------------------------------------------

export type Tradability = 'liquid' | 'illiquid' | 'issuer_only' | 'dead';

export interface TradabilityInputs {
  priceUsd: number | null;
  liquidityUsd: number | null;
  traders24h: number | null;
  /** null = Tiefe unbekannt (blockiert liquid NICHT) */
  depth10kBps: number | null;
  issuerRedeemable: boolean;
}

export interface TradabilityCfg {
  minLiquidityUsd: number;
  minTraders24h: number;
  maxImpact10kBps: number;
}

export const classifyTradability = (i: TradabilityInputs, cfg: TradabilityCfg): Tradability => {
  const liquid =
    i.liquidityUsd != null &&
    i.liquidityUsd >= cfg.minLiquidityUsd &&
    i.traders24h != null &&
    i.traders24h >= cfg.minTraders24h &&
    (i.depth10kBps == null || i.depth10kBps <= cfg.maxImpact10kBps);
  if (liquid) return 'liquid';
  if (i.priceUsd != null && i.priceUsd > 0) return 'illiquid';
  if (i.issuerRedeemable) return 'issuer_only';
  return 'dead';
};

// ---------------------------------------------------------------------------
// Hysterese: Wechsel erst nach N Läufen bergauf / M Läufen bergab (§9 Schritt 6)
// ---------------------------------------------------------------------------

const RANK: Record<Tradability, number> = { dead: 0, issuer_only: 1, illiquid: 2, liquid: 3 };

export interface HysteresisState {
  tradability: Tradability;
  passStreak: number;
  failStreak: number;
}

export const applyHysteresis = (
  state: HysteresisState,
  measured: Tradability,
  promoteAfterRuns: number,
  demoteAfterRuns: number,
): HysteresisState & { changed: boolean } => {
  if (measured === state.tradability) {
    return { tradability: state.tradability, passStreak: 0, failStreak: 0, changed: false };
  }
  const up = RANK[measured] > RANK[state.tradability];
  const passStreak = up ? state.passStreak + 1 : 0;
  const failStreak = up ? 0 : state.failStreak + 1;
  if ((up && passStreak >= promoteAfterRuns) || (!up && failStreak >= demoteAfterRuns)) {
    return { tradability: measured, passStreak: 0, failStreak: 0, changed: true };
  }
  return { tradability: state.tradability, passStreak, failStreak, changed: false };
};

// ---------------------------------------------------------------------------
// Kleine Mess-Helfer
// ---------------------------------------------------------------------------

/** 24h-Volumen aus Buy+Sell; beide unbekannt -> null (nichts erfinden). */
export const volume24h = (stats?: { buyVolume?: number; sellVolume?: number }): number | null =>
  stats?.buyVolume == null && stats?.sellVolume == null
    ? null
    : (stats?.buyVolume ?? 0) + (stats?.sellVolume ?? 0);

/**
 * Tiefe (bps) aus dem Redis-Quote-Cache des quotes-Jobs.
 * ponytail: Shape-Annahme {priceImpactBps: number}; passt der Cache-Eintrag
 * nicht, ist die Tiefe ehrlich null (nie geraten).
 */
export const depthFromQuoteJson = (json: string | null): number | null => {
  if (!json) return null;
  try {
    const q = JSON.parse(json) as { priceImpactBps?: unknown };
    return typeof q.priceImpactBps === 'number' && Number.isFinite(q.priceImpactBps)
      ? Math.round(q.priceImpactBps)
      : null;
  } catch {
    return null;
  }
};

/** Pyth-Feed nur bei EXAKTEM base-Match setzen, sonst null — NIE raten (§3.3). */
export const exactFeedId = (
  feeds: { feedId: string; baseSymbol: string }[],
  ticker: string,
): string | null => {
  // Hermes kennt Klassen-Aktien nur mit Bindestrich (BRK.B -> BRK-B, Messung 5)
  const norm = (s: string) => s.toUpperCase().replace(/\./g, '-');
  const hit = feeds.find((f) => norm(f.baseSymbol) === norm(ticker));
  return hit?.feedId ?? null;
};

// ---------------------------------------------------------------------------
// Multiplikator-Update ("Rest täglich"-Pfad, gleiche Regeln wie multiplier-Job)
// ---------------------------------------------------------------------------

export interface MultiplierState {
  sharesMultiplier: string;
  pendingMultiplier: string | null;
  pendingMultiplierAt: Date | null;
  multiplierSource: string;
}

export interface MultiplierUpdate {
  /** nur gesetzt bei Wert-Änderung => history-Zeile schreiben */
  sharesMultiplier?: string;
  sharesMultiplierAt?: Date;
  multiplierSource?: 'onchain_scaled_ui';
  pendingMultiplier?: string | null;
  pendingMultiplierAt?: Date | null;
}

export const multiplierUpdate = (
  stored: MultiplierState,
  decoded: DecodedMint,
  now: Date,
): MultiplierUpdate | null => {
  const upd: MultiplierUpdate = {};
  const cur = currentMultiplier(decoded, now);
  if (Number(stored.sharesMultiplier) !== cur) {
    upd.sharesMultiplier = String(cur);
    upd.sharesMultiplierAt = now;
  }
  const pend = pendingMultiplier(decoded, now);
  const storedVal = stored.pendingMultiplier == null ? null : Number(stored.pendingMultiplier);
  const storedAt = stored.pendingMultiplierAt?.getTime() ?? null;
  if (storedVal !== (pend?.value ?? null) || storedAt !== (pend?.effectiveAt.getTime() ?? null)) {
    upd.pendingMultiplier = pend ? String(pend.value) : null;
    upd.pendingMultiplierAt = pend ? pend.effectiveAt : null;
  }
  if (stored.multiplierSource !== 'onchain_scaled_ui') upd.multiplierSource = 'onchain_scaled_ui';
  return Object.keys(upd).length > 0 ? upd : null;
};
