// Mengenrechnung für Jupiter-Ultra-Quotes/-Orders (plan.md §6/§8).
// Intern IMMER rohe Preise; hier werden nur Basiseinheiten-Beträge gebaut.

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const USDC_DECIMALS = 6;

/** buy: sizeUsd in USDC-Basiseinheiten (6 Decimals). */
export const buyAmountRaw = (sizeUsd: number): string =>
  String(Math.round(sizeUsd * 10 ** USDC_DECIMALS));

/**
 * sell: Token-Menge = sizeUsd / roher Preis, in Basiseinheiten des Tokens.
 * null wenn kein brauchbarer roher Preis (kein Markt) — nie 0 erfinden.
 * ponytail: Float-Rechenweg; bei size <= 100k und Aktienpreisen weit unter
 * 2^53. BigInt-Pfad erst, wenn Preise < 1e-4 real auftauchen.
 */
export const sellAmountRaw = (
  sizeUsd: number,
  rawPrice: number,
  decimals: number,
): string | null =>
  Number.isFinite(rawPrice) && rawPrice > 0
    ? String(Math.round((sizeUsd / rawPrice) * 10 ** decimals))
    : null;

/**
 * Roher Ausführungspreis (USD je ganzem Token) aus einer Ultra-Order:
 * buy: USDC rein / Token raus; sell: Token rein / USDC raus.
 * null wenn Beträge unbrauchbar — kein erfundener Preis.
 */
export const execPriceFromOrder = (
  side: 'buy' | 'sell',
  order: { inAmount: string; outAmount: string },
  tokenDecimals: number,
): number | null => {
  const inAmount = Number(order.inAmount);
  const outAmount = Number(order.outAmount);
  const tokens = (side === 'buy' ? outAmount : inAmount) / 10 ** tokenDecimals;
  const usd = (side === 'buy' ? inAmount : outAmount) / 10 ** USDC_DECIMALS;
  return Number.isFinite(tokens) && Number.isFinite(usd) && tokens > 0 && usd > 0
    ? usd / tokens
    : null;
};
