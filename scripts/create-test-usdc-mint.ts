// Einmalig: eigenen Test-USDC-Mint auf Devnet anlegen (PERP-CONCEPT E5).
// 6 Decimals wie echtes USDC, Mint-Authority = Payer (Worker-Key), keine
// Freeze-Authority. Druckt die Mint-Adresse — sie gehört als TEST_USDC_MINT
// in .env.local und in die Railway-Services worker + web.
//   npx tsx scripts/create-test-usdc-mint.ts
import { Connection, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { createMint } from '@solana/spl-token';
import { env, solanaDevnetRpcUrl } from '../packages/shared/src/env.ts';
import { loadPayer } from '../packages/shared/src/solana/payer.ts';

const main = async () => {
  if (env.TEST_USDC_MINT) {
    console.log(`TEST_USDC_MINT ist bereits gesetzt: ${env.TEST_USDC_MINT} — nichts zu tun.`);
    return;
  }
  const payer = loadPayer();
  const connection = new Connection(solanaDevnetRpcUrl(), 'confirmed');
  const balance = await connection.getBalance(payer.publicKey);
  console.log(`Payer ${payer.publicKey.toBase58()} · ${balance / LAMPORTS_PER_SOL} SOL auf Devnet`);
  if (balance < 0.05 * LAMPORTS_PER_SOL) throw new Error('Payer hat zu wenig SOL für Rent (Airdrop nötig)');

  const mint = await createMint(connection, payer, payer.publicKey, null, 6);
  console.log(`\nTest-USDC-Mint angelegt: ${mint.toBase58()}`);
  console.log(`\nIn .env.local und Railway (worker + web) eintragen:\nTEST_USDC_MINT=${mint.toBase58()}`);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
