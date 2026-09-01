import { describe, expect, it } from 'vitest';
import { buyAmountRaw, execPriceFromOrder, sellAmountRaw } from './quote.ts';

describe('buyAmountRaw', () => {
  it('rechnet USD in USDC-Basiseinheiten (6 Decimals)', () => {
    expect(buyAmountRaw(1000)).toBe('1000000000');
    expect(buyAmountRaw(100000)).toBe('100000000000');
  });
});

describe('sellAmountRaw', () => {
  it('Token-Menge = size / roher Preis, in Basiseinheiten', () => {
    // 10000 USD / 250 USD = 40 Token, 8 Decimals => 40e8
    expect(sellAmountRaw(10000, 250, 8)).toBe('4000000000');
    // 1000 / 333.33 ≈ 3.0000300, 6 Decimals, gerundet
    expect(sellAmountRaw(1000, 333.33, 6)).toBe(String(Math.round((1000 / 333.33) * 1e6)));
  });

  it('null ohne brauchbaren Preis — nie 0 erfinden', () => {
    expect(sellAmountRaw(1000, 0, 6)).toBeNull();
    expect(sellAmountRaw(1000, -1, 6)).toBeNull();
    expect(sellAmountRaw(1000, Number.NaN, 6)).toBeNull();
  });
});

describe('execPriceFromOrder', () => {
  it('buy: USDC rein / Token raus', () => {
    // 1000 USDC rein, 4 Token (8 Decimals) raus => 250 USD/Token roh
    expect(execPriceFromOrder('buy', { inAmount: '1000000000', outAmount: '400000000' }, 8)).toBe(250);
  });

  it('sell: Token rein / USDC raus', () => {
    expect(execPriceFromOrder('sell', { inAmount: '400000000', outAmount: '1000000000' }, 8)).toBe(250);
  });

  it('null bei unbrauchbaren Beträgen', () => {
    expect(execPriceFromOrder('buy', { inAmount: '1000000000', outAmount: '0' }, 8)).toBeNull();
    expect(execPriceFromOrder('sell', { inAmount: 'abc', outAmount: '1000000000' }, 8)).toBeNull();
  });
});
