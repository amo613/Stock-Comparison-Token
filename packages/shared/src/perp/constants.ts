// Anchor-freie Perp-Konstanten und Fixed-Point-Helfer — die EINZIGE Perp-Quelle,
// die Client-Komponenten importieren dürfen: `program.ts` zieht @anchor-lang/core +
// web3.js nach, das gehört nicht in den Browser-Bundle. `program.ts` re-exportiert alles.
import idl from './idl.json' with { type: 'json' };

/** IDL aus `anchor build` (npm run perp:sync-idl) — Fehlercodes/-namen, Adresse. */
export const PERP_IDL = idl;

/** Kapitel 1 §0: EINE Skala 1e6 für Preis, Größe und USDC. */
export const E6 = 1_000_000n;
export const BPS = 10_000n;

export const SIDE = { LONG: 1, SHORT: 2 } as const;
export const MARKET_STATUS = { ACTIVE: 0, REDUCE_ONLY: 1, PAUSED: 2, SETTLEMENT: 3 } as const;
export const SESSION = { RTH: 0, OFF_HOURS: 1, CLOSED: 2, HALTED: 3 } as const;
export const MARKET_TYPE = { index: 1, convergence: 2, pre_ipo: 3 } as const;

/** Dezimalzahl → Fixed-Point e6 (bigint), kaufmännisch gerundet. */
export const toE6 = (n: number): bigint => BigInt(Math.round(n * 1e6));
export const fromE6 = (v: bigint | { toString(): string }): number => Number(BigInt(v.toString())) / 1e6;
export const big = (v: { toString(): string }): bigint => BigInt(v.toString());

/** e6-bigint → exakter Dezimalstring ("1234.567890") für numeric-Spalten — kein Float im Weg. */
export const e6ToDecimal = (v: bigint): string => {
  const neg = v < 0n;
  const abs = neg ? -v : v;
  return `${neg ? '-' : ''}${abs / E6}.${(abs % E6).toString().padStart(6, '0')}`;
};

/** M2 (Kapitel 1 §6): Offset-Index = 10000 + Spread in bp — konstruktiv positiv, alle M1-Formeln gelten. */
export const M2_OFFSET_E6 = 10_000n * E6;
/** e6-Offset-Index → Abweichung Wrapper↔fair in bp (nur Anzeige, nie Rechenpfad). */
export const deviationBp = (indexPriceE6: bigint): number => Number(indexPriceE6 - M2_OFFSET_E6) / 1e6;
