import { describe, expect, it } from 'vitest';
import { PERP_QUALITY } from '@ssc/shared/redis';
import { computeM3, type M3Source } from './m3.ts';

const src = (over: Partial<M3Source>): M3Source => ({
  tokenId: 1,
  symbol: 'X',
  category: 'pre_ipo',
  tradability: 'liquid',
  priceScaled: 100,
  liquidityUsd: 1000,
  ...over,
});

describe('computeM3 (liquiditätsgewichteter Composite)', () => {
  it('gewichtet nach Liquidität; conf = (max − min) / 2', () => {
    const t = computeM3({
      sources: [src({ tokenId: 1, priceScaled: 100, liquidityUsd: 1000 }), src({ tokenId: 2, priceScaled: 110, liquidityUsd: 3000 })],
      leverageMaxX10: 20,
    });
    expect(t).toMatchObject({ index: 107.5, conf: 5, phase: 'open', quality: 0, leverageMaxX10: 20 });
    expect(t?.inputs.sources).toEqual([
      expect.objectContaining({ tokenId: 1, used: true, weight: 0.25 }),
      expect.objectContaining({ tokenId: 2, used: true, weight: 0.75 }),
    ]);
  });

  it('eine Quelle ⇒ WIDE_CONF', () => {
    const t = computeM3({ sources: [src({})], leverageMaxX10: 20 });
    expect(t).toMatchObject({ index: 100, conf: 0, quality: PERP_QUALITY.WIDE_CONF });
  });

  it('illiquide, gehebelte und preislose Token fliegen raus; ohne Quelle kein Tick', () => {
    const t = computeM3({
      sources: [
        src({ tokenId: 1, priceScaled: 100, liquidityUsd: 1000 }),
        src({ tokenId: 2, tradability: 'illiquid', priceScaled: 50 }),
        src({ tokenId: 3, category: 'leveraged', priceScaled: 10, liquidityUsd: 5000 }),
        src({ tokenId: 4, priceScaled: null }),
        src({ tokenId: 5, liquidityUsd: null }),
      ],
      leverageMaxX10: 20,
    });
    expect(t?.index).toBe(100);
    expect(t?.inputs.sources).toEqual([
      expect.objectContaining({ tokenId: 1, used: true }),
      expect.objectContaining({ tokenId: 2, used: false, weight: 0 }),
      expect.objectContaining({ tokenId: 3, used: false }),
      expect.objectContaining({ tokenId: 4, used: false }),
      expect.objectContaining({ tokenId: 5, used: false }),
    ]);
    expect(computeM3({ sources: [src({ tradability: 'dead' })], leverageMaxX10: 20 })).toBeNull();
    expect(computeM3({ sources: [], leverageMaxX10: 20 })).toBeNull();
  });
});
