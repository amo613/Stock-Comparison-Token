import { describe, expect, it } from 'vitest';
import { decodePriceUpdateV2 } from './pyth-onchain.ts';

/** Synthetisches PriceUpdateV2-Konto (Anchor-Layout, little-endian). */
const buildAccount = (opts: {
  verification: 'full' | 'partial';
  feedId?: string;
  price: bigint;
  conf: bigint;
  exponent: number;
  publishTime: number;
}): Uint8Array => {
  const levelLen = opts.verification === 'full' ? 1 : 2;
  const data = new Uint8Array(8 + 32 + levelLen + 84 + 8);
  const view = new DataView(data.buffer);
  let off = 8 + 32;
  if (opts.verification === 'full') {
    view.setUint8(off, 1);
    off += 1;
  } else {
    view.setUint8(off, 0); // Partial-Tag
    view.setUint8(off + 1, 5); // num_signatures
    off += 2;
  }
  const feed = Buffer.from(
    opts.feedId ?? '49f6b65cb1de6b10eaf75e7c03ca029c306d0357e91b5311b175084a5ad55688',
    'hex',
  );
  data.set(feed, off);
  off += 32;
  view.setBigInt64(off, opts.price, true);
  view.setBigUint64(off + 8, opts.conf, true);
  view.setInt32(off + 16, opts.exponent, true);
  view.setBigInt64(off + 20, BigInt(opts.publishTime), true);
  view.setBigInt64(off + 28, BigInt(opts.publishTime - 1), true);
  view.setBigUint64(off + 52, 123456789n, true); // posted_slot
  return data;
};

describe('decodePriceUpdateV2', () => {
  it('decodes a full-verified account with exponent scaling', () => {
    const p = decodePriceUpdateV2(
      buildAccount({
        verification: 'full',
        price: 31707000000n,
        conf: 12500000n,
        exponent: -8,
        publishTime: 1788221866,
      }),
    );
    expect(p.verificationLevel).toBe('full');
    expect(p.price).toBeCloseTo(317.07, 8);
    expect(p.conf).toBeCloseTo(0.125, 8);
    expect(p.publishTime.toISOString()).toBe('2026-09-01T00:17:46.000Z');
    expect(p.postedSlot).toBe(123456789n);
    expect(p.feedId).toBe('49f6b65cb1de6b10eaf75e7c03ca029c306d0357e91b5311b175084a5ad55688');
  });

  it('partial verification shifts every offset by one byte', () => {
    const p = decodePriceUpdateV2(
      buildAccount({
        verification: 'partial',
        price: 7883342880000n,
        conf: 684400000n,
        exponent: -8,
        publishTime: 1788221866,
      }),
    );
    expect(p.verificationLevel).toBe('partial');
    expect(p.price).toBeCloseTo(78833.4288, 4);
  });

  it('rejects unknown verification tags and truncated accounts', () => {
    const bad = buildAccount({
      verification: 'full',
      price: 1n,
      conf: 1n,
      exponent: 0,
      publishTime: 1,
    });
    bad[40] = 7;
    expect(() => decodePriceUpdateV2(bad)).toThrow(/verification level/);
    expect(() => decodePriceUpdateV2(new Uint8Array(50))).toThrow(/too small/);
  });
});
