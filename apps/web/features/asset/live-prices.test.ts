import { describe, expect, it } from 'vitest';
import type { PriceMessage } from '@ssc/shared/redis';
import { backoffMs, parsePriceMessage, upsertPrice } from '../../lib/use-live-prices.ts';

const msg = (overrides: Partial<PriceMessage> = {}): PriceMessage => ({
  mint: 'Mint111',
  symbol: 'AAPLx',
  price: 232.1,
  priceScaled: 231.4,
  fairValue: 231.9,
  spreadBps: 8.6,
  refIsStale: false,
  priceBlockId: 123,
  srcUpdatedAt: '2026-08-31T12:00:00Z',
  ts: '2026-08-31T12:00:01Z',
  ...overrides,
});

describe('parsePriceMessage', () => {
  it('akzeptiert eine gültige Nachricht als JSON-String', () => {
    expect(parsePriceMessage(JSON.stringify(msg()))).toEqual(msg());
  });

  it('akzeptiert null-Felder (stale Referenz => spreadBps null)', () => {
    const m = msg({ spreadBps: null, fairValue: null, refIsStale: true });
    expect(parsePriceMessage(JSON.stringify(m))).toEqual(m);
  });

  it('lehnt kaputtes JSON und falsche Shapes ab (null, nie werfen)', () => {
    expect(parsePriceMessage('{nope')).toBeNull();
    expect(parsePriceMessage(JSON.stringify({ symbol: 'AAPLx' }))).toBeNull();
    expect(parsePriceMessage(JSON.stringify(msg({ price: '232' as unknown as number })))).toBeNull();
    expect(parsePriceMessage(undefined)).toBeNull();
  });
});

describe('upsertPrice', () => {
  it('legt das Symbol an und ersetzt es bei neuer Nachricht', () => {
    const first = upsertPrice(new Map(), msg());
    expect(first.get('AAPLx')?.price).toBe(232.1);
    const second = upsertPrice(first, msg({ price: 233 }));
    expect(second.get('AAPLx')?.price).toBe(233);
    expect(second.size).toBe(1);
  });

  it('mutiert die alte Map nicht (neue Referenz für React-State)', () => {
    const prev = new Map<string, PriceMessage>();
    const next = upsertPrice(prev, msg());
    expect(next).not.toBe(prev);
    expect(prev.size).toBe(0);
  });

  it('hält mehrere Symbole nebeneinander', () => {
    const m = upsertPrice(upsertPrice(new Map(), msg()), msg({ symbol: 'AAPLon', price: 230 }));
    expect([...m.keys()].sort()).toEqual(['AAPLon', 'AAPLx']);
  });
});

describe('backoffMs', () => {
  it('verdoppelt ab 1 s und deckelt bei 10 s', () => {
    expect([0, 1, 2, 3, 4, 10].map(backoffMs)).toEqual([1000, 2000, 4000, 8000, 10_000, 10_000]);
  });
});
