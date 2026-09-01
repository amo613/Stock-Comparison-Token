import { describe, expect, it } from 'vitest';
import { execPriceFromOrder, planQuoteCalls, QUOTE_SIZES } from './quotes.job.ts';

describe('execPriceFromOrder', () => {
  it('sizeUsd / (outAmount / 10^decimals) — roher Preis', () => {
    // 1.000 USD kaufen 4,132 Token (8 Decimals) => ~242,01 USD/Token roh
    expect(execPriceFromOrder(1000, '413200000', 8)).toBeCloseTo(242.014, 3);
    // 6 Decimals
    expect(execPriceFromOrder(10_000, '50000000', 6)).toBeCloseTo(200);
  });

  it('outAmount 0 oder Unfug: null statt erfundener Werte', () => {
    expect(execPriceFromOrder(1000, '0', 8)).toBeNull();
    expect(execPriceFromOrder(1000, 'not-a-number', 8)).toBeNull();
  });
});

describe('planQuoteCalls (Budget + Viewer-Vorrang + Round-Robin)', () => {
  it('viewer token first, sizes ascending, budget caps the tail', () => {
    const { calls, nextCursor } = planQuoteCalls({
      viewerMints: ['V1'],
      topMints: ['T1', 'T2', 'T3'],
      cursor: 0,
      maxCalls: 3,
    });
    expect(calls).toEqual([
      { mint: 'V1', sizeUsd: 1000 },
      { mint: 'V1', sizeUsd: 10_000 },
      { mint: 'V1', sizeUsd: 100_000 },
    ]);
    // T1 kam nicht dran: Cursor bleibt stehen
    expect(nextCursor).toBe(0);
  });

  it('no viewers: top-N ab Cursor, Cursor rückt über voll bediente vor', () => {
    const { calls, nextCursor } = planQuoteCalls({
      viewerMints: [],
      topMints: ['T1', 'T2', 'T3'],
      cursor: 1,
      maxCalls: 4,
    });
    expect(calls).toEqual([
      { mint: 'T2', sizeUsd: 1000 },
      { mint: 'T2', sizeUsd: 10_000 },
      { mint: 'T2', sizeUsd: 100_000 },
      { mint: 'T3', sizeUsd: 1000 },
    ]);
    // T2 voll bedient => Cursor 2; T3 nur teilweise => bleibt als nächster dran
    expect(nextCursor).toBe(2);
  });

  it('cursor wraps around the top list', () => {
    const { calls, nextCursor } = planQuoteCalls({
      viewerMints: [],
      topMints: ['T1', 'T2'],
      cursor: 1,
      maxCalls: 6,
    });
    expect(calls.map((c) => c.mint)).toEqual(['T2', 'T2', 'T2', 'T1', 'T1', 'T1']);
    expect(nextCursor).toBe(1); // (1 + 2) % 2
  });

  it('viewer der auch Top-N ist wird nicht doppelt bedient, zählt aber als bedient', () => {
    const { calls, nextCursor } = planQuoteCalls({
      viewerMints: ['T1'],
      topMints: ['T1', 'T2'],
      cursor: 0,
      maxCalls: 6,
    });
    expect(calls.map((c) => c.mint)).toEqual(['T1', 'T1', 'T1', 'T2', 'T2', 'T2']);
    expect(nextCursor).toBe(0); // beide voll bedient, einmal rum
  });

  it('empty top list: no calls beyond viewers, cursor 0', () => {
    const { calls, nextCursor } = planQuoteCalls({
      viewerMints: [],
      topMints: [],
      cursor: 5,
      maxCalls: 3,
    });
    expect(calls).toEqual([]);
    expect(nextCursor).toBe(0);
  });

  it('sizes sind 1k/10k/100k aufsteigend', () => {
    expect([...QUOTE_SIZES]).toEqual([1000, 10_000, 100_000]);
  });
});
