import { describe, expect, it } from 'vitest';
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';
import { parseSecretKey } from './payer.ts';

describe('parseSecretKey', () => {
  const kp = Keypair.generate();

  it('liest base58 und JSON-Array auf denselben Key', () => {
    const fromB58 = Keypair.fromSecretKey(parseSecretKey(bs58.encode(kp.secretKey)));
    const fromArr = Keypair.fromSecretKey(parseSecretKey(JSON.stringify(Array.from(kp.secretKey))));
    expect(fromB58.publicKey.equals(kp.publicKey)).toBe(true);
    expect(fromArr.publicKey.equals(kp.publicKey)).toBe(true);
  });

  it('lehnt kaputte Arrays ab', () => {
    expect(() => parseSecretKey('["a", 1]')).toThrow('JSON-Array');
  });
});
