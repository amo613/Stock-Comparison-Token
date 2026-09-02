// Serialisierte DTOs für die Asset-Seite (RSC -> Client): nur Plain-Daten,
// Dates als ISO-Strings, numeric bleibt String (lib/fmt.ts formatiert).
import { fmtUsd } from '../../lib/fmt.ts';

export type TokenCategory = 'spot' | 'leveraged' | 'pre_ipo';
export type Tradability = 'liquid' | 'illiquid' | 'issuer_only' | 'dead';

export interface RouteDto {
  kind: 'amm' | 'issuer_mint';
  isAvailable: boolean;
  requiresKyc: boolean | null;
  minSizeUsd: string | null;
  notes: string | null;
}

export interface MultiplierChangeDto {
  changedAt: string; // ISO
  multiplier: string; // numeric-String
  source: string | null;
}

export interface IssuerDto {
  slug: string;
  name: string;
  instrumentType: string | null;
  redeemable: boolean | null;
  redeemRequiresKyc: boolean | null;
  redeemMinSizeUsd: string | null;
  riskNotes: string | null;
}

export interface LatestDto {
  priceScaled: string | null;
  refPrice: string | null; // Aktienkurs = skalierter fairer Wert
  refIsStale: boolean | null;
  spreadVsFairBps: number | null;
  execPrice1k: string | null; // roh — Anzeige skaliert (roh / Multiplikator)
  execPrice10k: string | null;
  execPrice100k: string | null;
  liquidityUsd: string | null;
  traders24h: number | null;
  srcUpdatedAt: string | null; // ISO, Alters-Badge
}

export interface WrapperDto {
  tokenId: number;
  mint: string;
  symbol: string | null;
  category: TokenCategory;
  tradability: Tradability;
  leverageFactor: number | null;
  leverageDirection: string | null;
  sharesMultiplier: string; // numeric-String
  sharesMultiplierAt: string | null; // ISO
  issuer: IssuerDto;
  routes: RouteDto[];
  history: MultiplierChangeDto[]; // aufsteigend nach changedAt
  latest: LatestDto | null;
}

const nf6 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });

/** Multiplikator-Anzeige: bis 6 Nachkommastellen (1.00327), ohne Nachnullen. */
export const fmtMultiplier = (v: string | number | null | undefined): string => {
  if (v == null) return '—';
  const n = typeof v === 'string' ? Number(v) : v;
  return Number.isFinite(n) ? nf6.format(n) : '—';
};

/** Mint-Adresse gekürzt: „Xxxx…yyyy". */
export const shortMint = (mint: string): string =>
  mint.length <= 12 ? mint : `${mint.slice(0, 4)}…${mint.slice(-4)}`;

/** Einlösbarkeit als ehrlicher Satz — null heißt unbekannt, nie erfinden. */
export const redeemLabel = (i: IssuerDto): string => {
  if (i.redeemable == null) return 'redeemability unknown';
  if (!i.redeemable) return 'not redeemable';
  const parts = ['redeemable'];
  if (i.redeemRequiresKyc) parts.push('KYC required');
  if (i.redeemMinSizeUsd != null) parts.push(`from ${fmtUsd(i.redeemMinSizeUsd)}`);
  return parts.join(', ');
};
