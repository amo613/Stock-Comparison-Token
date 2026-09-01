import { describe, expect, it } from 'vitest';
import { priceFeedAccount } from './pyth-onchain-source.ts';

describe('priceFeedAccount (Push-Oracle-PDA)', () => {
  it('reproduziert die dokumentierte SOL/USD-Shard-0-Adresse (Ground Truth)', () => {
    // docs.pyth.network push-feeds: SOL/USD Shard 0 = 7UVimf…jLiE
    const SOL_FEED = 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d';
    expect(priceFeedAccount(SOL_FEED, 0)).toBe('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE');
  });

  it('0x-Präfix wird toleriert, andere Shards ergeben andere Adressen', () => {
    const SOL_FEED = '0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d';
    expect(priceFeedAccount(SOL_FEED, 0)).toBe('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE');
    expect(priceFeedAccount(SOL_FEED, 1)).not.toBe(priceFeedAccount(SOL_FEED, 0));
  });
});
