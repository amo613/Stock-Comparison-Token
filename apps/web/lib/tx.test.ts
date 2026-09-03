import { describe, expect, it } from 'vitest';
import { Keypair } from '@solana/web3.js';
import { buildMemoTransaction, deserialize, MEMO_PROGRAM_ID, serializeUnsigned } from './tx.ts';

describe('buildMemoTransaction', () => {
  it('Fee-Payer = Nutzer, eine Memo-Instruktion, base64-Roundtrip verlustfrei', () => {
    const user = Keypair.generate().publicKey;
    const blockhash = Keypair.generate().publicKey.toBase58(); // 32 Byte base58 reicht als Blockhash-Form
    const tx = buildMemoTransaction(user, blockhash, 'fairwert devnet signing test');
    const back = deserialize(serializeUnsigned(tx));
    expect(back.feePayer?.equals(user)).toBe(true);
    expect(back.recentBlockhash).toBe(blockhash);
    expect(back.instructions).toHaveLength(1);
    expect(back.instructions[0]?.programId.equals(MEMO_PROGRAM_ID)).toBe(true);
    expect(back.instructions[0]?.data.toString('utf8')).toBe('fairwert devnet signing test');
    expect(back.instructions[0]?.keys[0]?.isSigner).toBe(true);
    expect(back.signatures.every((s) => s.signature === null)).toBe(true);
  });
});
