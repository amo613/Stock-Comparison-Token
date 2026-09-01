// =============================================================================
// Jupiter-Referral: Fee-Token-Accounts für den Referral-Account anlegen.
//
// !!! NICHT AUSFÜHREN, BIS SOL AUFGELADEN IST — Jupiter legt die Accounts nur
// !!! per On-Chain-Transaktion an (Rent + Fees zahlt der Payer). Abgesprochen:
// !!! dieser Schritt wird als ALLERLETZTES getestet (31.08.2026).
// Bis dahin bleibt die Gebühr ohnehin 0 (config jupiter_fee_bps, plan.md §8) —
// ohne Gebühr braucht keine Order ein Referral-Token-Konto.
//
// Ausführung (später):
//   PAYER_KEYPAIR_PATH=~/.config/solana/id.json \
//   npx tsx scripts/create-referral-token-accounts.ts [mint ...]
// Ohne Argumente: USDC + wSOL (die Quote-Seiten unserer Swaps).
// =============================================================================
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { Connection, Keypair, PublicKey, sendAndConfirmTransaction } from '@solana/web3.js';
import { ReferralProvider } from '@jup-ag/referral-sdk';
import { env, solanaRpcUrl } from '@ssc/shared/env';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const WSOL = 'So11111111111111111111111111111111111111112';

if (!env.JUPITER_REFERRAL_ACCOUNT) {
  console.error('JUPITER_REFERRAL_ACCOUNT fehlt in .env.local');
  process.exit(1);
}

const keypairPath =
  process.env.PAYER_KEYPAIR_PATH ?? `${homedir()}/.config/solana/id.json`;
const payer = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(keypairPath, 'utf8')) as number[]),
);

const connection = new Connection(solanaRpcUrl(), 'confirmed');
const provider = new ReferralProvider(connection);
const referralAccount = new PublicKey(env.JUPITER_REFERRAL_ACCOUNT);
const mints = process.argv.slice(2).length > 0 ? process.argv.slice(2) : [USDC, WSOL];

console.log(`payer: ${payer.publicKey.toBase58()}`);
console.log(`referral account: ${referralAccount.toBase58()}`);

for (const mint of mints) {
  const { tx, referralTokenAccountPubKey } = await provider.initializeReferralTokenAccountV2({
    payerPubKey: payer.publicKey,
    referralAccountPubKey: referralAccount,
    mint: new PublicKey(mint),
  });

  const existing = await connection.getAccountInfo(referralTokenAccountPubKey);
  if (existing) {
    console.log(`✓ ${mint}: Fee-Konto existiert bereits (${referralTokenAccountPubKey.toBase58()})`);
    continue;
  }

  const signature = await sendAndConfirmTransaction(connection, tx, [payer]);
  console.log(`✓ ${mint}: Fee-Konto angelegt ${referralTokenAccountPubKey.toBase58()} (tx ${signature})`);
}

console.log('fertig — Gebühr erst nach Messung Woche 6 aktivieren (config jupiter_fee_bps).');
