// M3 Pre-IPO-Composite: liquiditätsgewichteter Mittelwert der skalierten
// Wrapper-Preise über die Ampel-liquiden Token des Underlyings (24/7). Pur.
import { PERP_QUALITY } from '@ssc/shared/redis';
import type { TickCore } from './tick.ts';

export interface M3Source {
  tokenId: number;
  symbol: string | null;
  category: string;
  tradability: string;
  priceScaled: number | null;
  liquidityUsd: number | null;
}

const usable = (s: M3Source) =>
  s.tradability === 'liquid' &&
  // Hebelprodukte (SPCX2L/2S) sind KEIN Preis des Underlyings — nie in den Composite
  s.category !== 'leveraged' &&
  s.priceScaled != null &&
  s.priceScaled > 0 &&
  s.liquidityUsd != null &&
  s.liquidityUsd > 0;

/** null = keine Quelle ⇒ kein Tick. */
export const computeM3 = (i: { sources: M3Source[]; leverageMaxX10: number }): TickCore | null => {
  const used = i.sources.filter(usable);
  if (used.length === 0) return null;
  const liq = used.reduce((a, s) => a + (s.liquidityUsd ?? 0), 0);
  const index = used.reduce((a, s) => a + (s.priceScaled ?? 0) * (s.liquidityUsd ?? 0), 0) / liq;
  const prices = used.map((s) => s.priceScaled ?? 0);
  return {
    index,
    conf: (Math.max(...prices) - Math.min(...prices)) / 2,
    phase: 'open',
    quality: used.length < 2 ? PERP_QUALITY.WIDE_CONF : 0,
    leverageMaxX10: i.leverageMaxX10,
    inputs: {
      sources: i.sources.map((s) => ({
        ...s,
        used: usable(s),
        weight: usable(s) ? (s.liquidityUsd ?? 0) / liq : 0,
      })),
    },
  };
};
