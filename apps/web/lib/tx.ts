// Transaktionen serverseitig bauen (PERP-CONCEPT B.2: Server baut, Nutzer
// signiert im Privy-Fenster, Server sendet). Rein — kein RPC hier.
import { PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';

export const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

/** Signier-Beweis für Durchgang 1: eine Memo-Transaktion, Fee zahlt der Nutzer (E4). */
export const buildMemoTransaction = (
  feePayer: PublicKey,
  recentBlockhash: string,
  memo: string,
): Transaction => {
  const tx = new Transaction({ feePayer, recentBlockhash });
  tx.add(
    new TransactionInstruction({
      programId: MEMO_PROGRAM_ID,
      keys: [{ pubkey: feePayer, isSigner: true, isWritable: false }],
      data: Buffer.from(memo, 'utf8'),
    }),
  );
  return tx;
};

/** Unsigniert als base64 — genau das Format, das der Client an Privy übergibt (Uint8Array). */
export const serializeUnsigned = (tx: Transaction): string =>
  tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');

export const deserialize = (base64: string): Transaction => Transaction.from(Buffer.from(base64, 'base64'));
