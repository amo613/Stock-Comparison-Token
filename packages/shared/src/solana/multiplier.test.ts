import { describe, expect, it } from 'vitest';
import {
  TOKEN_2022_PROGRAM_ID,
  currentMultiplier,
  decodeMint,
  pendingMultiplier,
} from './multiplier.ts';

/** Baut ein synthetisches Token-2022-Mint-Konto mit ScaledUiAmount-TLV. */
const buildMint = (opts: {
  multiplier: number;
  newMultiplier?: number;
  effectiveTs?: number;
  supply?: bigint;
  decimals?: number;
}): Uint8Array => {
  const data = new Uint8Array(166 + 4 + 56);
  const view = new DataView(data.buffer);
  view.setBigUint64(36, opts.supply ?? 1_000_000n, true);
  view.setUint8(44, opts.decimals ?? 8);
  view.setUint8(45, 1); // initialized
  view.setUint8(165, 1); // AccountType::Mint
  view.setUint16(166, 25, true); // ExtensionType::ScaledUiAmount
  view.setUint16(168, 56, true); // length
  // authority = 32 Null-Bytes, dann die drei Werte:
  view.setFloat64(170 + 32, opts.multiplier, true);
  view.setBigInt64(170 + 40, BigInt(opts.effectiveTs ?? 0), true);
  view.setFloat64(170 + 48, opts.newMultiplier ?? opts.multiplier, true);
  return data;
};

describe('decodeMint (Token-2022 ScaledUiAmount)', () => {
  it('decodes the multiplier as f64 little-endian', () => {
    const mint = decodeMint(buildMint({ multiplier: 1.0523 }), TOKEN_2022_PROGRAM_ID);
    expect(mint.scaledUi?.multiplier).toBeCloseTo(1.0523, 10);
    expect(mint.isToken2022).toBe(true);
    expect(mint.decimals).toBe(8);
    expect(mint.supply).toBe(1_000_000n);
  });

  it('would produce garbage if misread as u64 (the classic trap)', () => {
    const data = buildMint({ multiplier: 1.0523 });
    const view = new DataView(data.buffer);
    const asU64 = view.getBigUint64(170 + 32, true);
    // 1.0523 als u64 gelesen ist eine absurd große Zahl — genau der Bug,
    // vor dem plan.md §3.1 warnt.
    expect(asU64 > 10n ** 18n).toBe(true);
    expect(view.getFloat64(170 + 32, true)).toBeCloseTo(1.0523, 10);
  });

  it('plain SPL mint (82 bytes, no extensions) → multiplier 1', () => {
    const data = new Uint8Array(82);
    new DataView(data.buffer).setUint8(44, 6);
    const mint = decodeMint(data, 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
    expect(mint.scaledUi).toBeNull();
    expect(mint.isToken2022).toBe(false);
    expect(currentMultiplier(mint)).toBe(1);
  });

  it('pending multiplier applies only AFTER its effective timestamp', () => {
    const now = new Date('2026-08-31T12:00:00Z');
    const future = Math.floor(now.getTime() / 1000) + 3600;
    const mint = decodeMint(
      buildMint({ multiplier: 1.05, newMultiplier: 2.1, effectiveTs: future }),
      TOKEN_2022_PROGRAM_ID,
    );
    // vorher: alter Wert, pending sichtbar
    expect(currentMultiplier(mint, now)).toBeCloseTo(1.05);
    expect(pendingMultiplier(mint, now)).toEqual({
      value: 2.1,
      effectiveAt: new Date(future * 1000),
    });
    // nachher: neuer Wert (Split), pending erledigt
    const later = new Date((future + 1) * 1000);
    expect(currentMultiplier(mint, later)).toBeCloseTo(2.1);
    expect(pendingMultiplier(mint, later)).toBeNull();
  });

  it('walks multiple TLV entries to find ScaledUiAmount', () => {
    // Erst eine fremde Extension (Typ 3, 12 Bytes), dann ScaledUiAmount.
    const inner = buildMint({ multiplier: 3.5 });
    const data = new Uint8Array(inner.length + 16);
    data.set(inner.subarray(0, 166));
    const view = new DataView(data.buffer);
    view.setUint16(166, 3, true);
    view.setUint16(168, 12, true);
    view.setUint16(182, 25, true);
    view.setUint16(184, 56, true);
    view.setFloat64(186 + 32, 3.5, true);
    view.setFloat64(186 + 48, 3.5, true);
    const mint = decodeMint(data, TOKEN_2022_PROGRAM_ID);
    expect(mint.extensions.map((e) => e.type)).toEqual([3, 25]);
    expect(mint.scaledUi?.multiplier).toBeCloseTo(3.5);
  });

  it('rejects truncated accounts', () => {
    expect(() => decodeMint(new Uint8Array(10))).toThrow(/too small/);
  });
});
