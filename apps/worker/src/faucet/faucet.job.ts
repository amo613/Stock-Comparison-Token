// Devnet-Faucet (PERP-CONCEPT E4/E5): der Worker hält Mint-Authority und
// Payer-Key. Das Web legt faucet_request-Zeilen an und reiht diesen Job ein
// (mehrere Versuche mit Backoff); hier wird gemintet bzw. SOL überwiesen und die
// Zeile mit Signatur/Status abgeschlossen. Idempotent je Zeile: die Signatur
// steht VOR dem Senden in der DB, ein Retry prüft erst den Chain-Status
// (retry.ts) — nie zweimal zahlen. Bestätigung per Polling, nie signatureSubscribe.
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { z } from 'zod';
import { getFaucetRequests, markFaucetRequest, markFaucetSent, type FaucetRequestRow } from '@ssc/shared/db/queries/faucet';
import { env, solanaDevnetRpcUrl } from '@ssc/shared/env';
import { sendAndConfirmByPolling } from '@ssc/shared/solana/confirm';
import { loadPayer } from '@ssc/shared/solana/payer';
import type { JobCtx, JobDef } from '../types.ts';
import { decideRetry, type ChainStatus } from './retry.ts';

const dataSchema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(20) });

const USDC_DECIMALS = 6;

let payer: Keypair | undefined;
let connection: Connection | undefined;
const deps = () => ({
  kp: (payer ??= loadPayer()),
  conn: (connection ??= new Connection(solanaDevnetRpcUrl(), 'confirmed')),
});

/** ATA idempotent anlegen + minten in EINER Tx (Payer = Mint-Authority). */
const usdcTransaction = (to: PublicKey, amount: number): Transaction => {
  if (!env.TEST_USDC_MINT) throw new Error('TEST_USDC_MINT fehlt — scripts/create-test-usdc-mint.ts zuerst');
  const mint = new PublicKey(env.TEST_USDC_MINT);
  const { kp } = deps();
  const ata = getAssociatedTokenAddressSync(mint, to, true);
  return new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, ata, to, mint),
    // Basiseinheiten: 10.000 USDC × 1e6 — bleibt weit unter 2^53.
    createMintToInstruction(mint, ata, kp.publicKey, BigInt(Math.round(amount * 10 ** USDC_DECIMALS))),
  );
};

const solTransaction = (to: PublicKey, amount: number): Transaction => {
  const { kp } = deps();
  return new Transaction().add(
    SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: to, lamports: Math.round(amount * LAMPORTS_PER_SOL) }),
  );
};

/** Chain-Status einer früher gesendeten Signatur (mit Historie — Devnet-RPCs vergessen schnell). */
const chainStatus = async (signature: string): Promise<ChainStatus> => {
  const { conn } = deps();
  const { value } = await conn.getSignatureStatuses([signature], { searchTransactionHistory: true });
  const s = value[0];
  if (!s) return 'unknown';
  if (s.err) return 'failed';
  return s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized' ? 'confirmed' : 'unknown';
};

const send = async (db: JobCtx['db'], row: FaucetRequestRow): Promise<string> => {
  const { kp, conn } = deps();
  const to = new PublicKey(row.wallet);
  const amount = Number(row.amount);
  const tx = row.kind === 'sol' ? solTransaction(to, amount) : usdcTransaction(to, amount);
  return sendAndConfirmByPolling(conn, tx, [kp], {
    onSigned: (signature) => markFaucetSent(db, row.id, signature),
  });
};

export const faucetJob: JobDef = {
  name: 'faucet',
  // On-demand: kein Scheduler — das Web reiht ein (queue.add('faucet', { ids }, { attempts, backoff })).
  async run({ db }, data, meta) {
    const { ids } = dataSchema.parse(data);
    const rows = await getFaucetRequests(db, ids);
    const lastAttempt = !meta || meta.attempt >= meta.maxAttempts;
    const now = new Date();
    let retryLater: unknown;
    for (const row of rows) {
      if (row.status !== 'queued') continue;
      const decision = decideRetry(row, row.signature ? await chainStatus(row.signature) : null, now);
      if (decision.action === 'confirm') {
        await markFaucetRequest(db, row.id, { status: 'confirmed', signature: row.signature ?? undefined });
        console.log(`[faucet] #${row.id} ${row.kind} war schon bestätigt (${row.signature}) — nur Zeile abgeschlossen`);
        continue;
      }
      if (decision.action === 'fail') {
        await markFaucetRequest(db, row.id, { status: 'failed', error: decision.reason });
        console.error(`[faucet] #${row.id} ${row.kind}: ${decision.reason}`);
        continue;
      }
      if (decision.action === 'wait') {
        // Signatur kann noch landen — nicht erneut zahlen, später wieder prüfen.
        if (lastAttempt) {
          await markFaucetRequest(db, row.id, {
            status: 'failed',
            error: `unconfirmed after retries — signature ${row.signature}`,
          });
          console.error(`[faucet] #${row.id} ${row.kind} unbestätigt nach allen Versuchen (${row.signature})`);
        } else {
          console.warn(`[faucet] #${row.id} ${row.kind} wartet auf Bestätigung von ${row.signature}`);
          retryLater ??= new Error(`faucet #${row.id} awaiting confirmation`);
        }
        continue;
      }
      try {
        const signature = await send(db, row);
        await markFaucetRequest(db, row.id, { status: 'confirmed', signature });
        console.log(`[faucet] ${row.kind} ${Number(row.amount)} → ${row.wallet.slice(0, 6)}… ${signature}`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (lastAttempt) {
          await markFaucetRequest(db, row.id, { status: 'failed', error: message.slice(0, 500) });
          console.error(`[faucet] #${row.id} ${row.kind} endgültig fehlgeschlagen:`, message);
        } else {
          // Zeile bleibt queued; hat sie schon eine Signatur, prüft der nächste Versuch erst die Chain.
          console.warn(`[faucet] #${row.id} ${row.kind} Versuch ${meta.attempt}/${meta.maxAttempts}: ${message} — bleibt queued`);
          retryLater ??= err;
        }
      }
    }
    // Wiederholung anstoßen (Backoff aus queue.add); bestätigte Zeilen werden beim nächsten Lauf übersprungen.
    if (retryLater) throw retryLater;
  },
};
