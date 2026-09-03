// Devnet-Faucet (PERP-CONCEPT E4/E5): der Worker hält Mint-Authority und
// Payer-Key. Das Web legt faucet_request-Zeilen an und reiht diesen Job ein
// (3 Versuche, Backoff); hier wird gemintet bzw. SOL überwiesen und die Zeile
// mit Signatur/Status abgeschlossen. Jede Zeile einzeln; ein Fehler lässt die
// Zeile bis zum letzten Versuch `queued` (BullMQ wiederholt, Bestätigtes wird
// übersprungen). Bestätigung per Polling, nie signatureSubscribe.
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { z } from 'zod';
import { getFaucetRequests, markFaucetRequest } from '@ssc/shared/db/queries/faucet';
import { env, solanaDevnetRpcUrl } from '@ssc/shared/env';
import { sendAndConfirmByPolling } from '@ssc/shared/solana/confirm';
import { loadPayer } from '@ssc/shared/solana/payer';
import type { JobDef } from '../types.ts';

const dataSchema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(20) });

const USDC_DECIMALS = 6;

let payer: Keypair | undefined;
let connection: Connection | undefined;
const deps = () => ({
  kp: (payer ??= loadPayer()),
  conn: (connection ??= new Connection(solanaDevnetRpcUrl(), 'confirmed')),
});

/** ATA idempotent anlegen + minten in EINER Tx (Payer = Mint-Authority). */
const sendUsdc = async (to: PublicKey, amount: number): Promise<string> => {
  if (!env.TEST_USDC_MINT) throw new Error('TEST_USDC_MINT fehlt — scripts/create-test-usdc-mint.ts zuerst');
  const mint = new PublicKey(env.TEST_USDC_MINT);
  const { kp, conn } = deps();
  const ata = getAssociatedTokenAddressSync(mint, to, true);
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, ata, to, mint),
    // Basiseinheiten: 10.000 USDC × 1e6 — bleibt weit unter 2^53.
    createMintToInstruction(mint, ata, kp.publicKey, BigInt(Math.round(amount * 10 ** USDC_DECIMALS))),
  );
  return sendAndConfirmByPolling(conn, tx, [kp]);
};

const sendSol = async (to: PublicKey, amount: number): Promise<string> => {
  const { kp, conn } = deps();
  const tx = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: to, lamports: Math.round(amount * LAMPORTS_PER_SOL) }),
  );
  return sendAndConfirmByPolling(conn, tx, [kp]);
};

export const faucetJob: JobDef = {
  name: 'faucet',
  // On-demand: kein Scheduler — das Web reiht ein (queue.add('faucet', { ids }, { attempts: 3, … })).
  async run({ db }, data, meta) {
    const { ids } = dataSchema.parse(data);
    const rows = await getFaucetRequests(db, ids);
    const lastAttempt = !meta || meta.attempt >= meta.maxAttempts;
    let firstError: unknown;
    for (const row of rows) {
      if (row.status !== 'queued') continue;
      try {
        const to = new PublicKey(row.wallet);
        const amount = Number(row.amount);
        const signature = row.kind === 'sol' ? await sendSol(to, amount) : await sendUsdc(to, amount);
        await markFaucetRequest(db, row.id, { status: 'confirmed', signature });
        console.log(`[faucet] ${row.kind} ${amount} → ${row.wallet.slice(0, 6)}… ${signature}`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (lastAttempt) {
          await markFaucetRequest(db, row.id, { status: 'failed', error: message.slice(0, 500) });
          console.error(`[faucet] #${row.id} ${row.kind} endgültig fehlgeschlagen:`, message);
        } else {
          console.warn(`[faucet] #${row.id} ${row.kind} Versuch ${meta.attempt}/${meta.maxAttempts}: ${message} — bleibt queued`);
          firstError ??= err;
        }
      }
    }
    // Wiederholung anstoßen (Backoff aus queue.add); bestätigte Zeilen sind beim nächsten Lauf übersprungen.
    if (firstError) throw firstError;
  },
};
