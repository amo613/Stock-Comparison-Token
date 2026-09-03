// Faucet manuell auslösen (Ops/Smoke): legt faucet_request-Zeilen für ein
// Wallet an und führt den Worker-Job direkt aus — 10.000 Test-USDC, dazu
// einmalig 0,25 SOL, sofern das Wallet noch keinen SOL-Grant hatte.
//   npx tsx scripts/run-faucet-once.ts <WALLET>        (ohne Wallet: Wegwerf-Wallet als Smoke-Test)
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import { getDb } from '../packages/shared/src/db/client.ts';
import { env, solanaDevnetRpcUrl } from '../packages/shared/src/env.ts';
import { faucetHistory, getFaucetRequests, insertFaucetRequests } from '../packages/shared/src/db/queries/faucet.ts';
import { FAUCET_WINDOW_MS, planFaucetGrants } from '../packages/shared/src/faucet/policy.ts';
import { faucetJob } from '../apps/worker/src/faucet/faucet.job.ts';

const main = async () => {
  const db = getDb();
  const arg = process.argv[2];
  const wallet = arg ? new PublicKey(arg).toBase58() : Keypair.generate().publicKey.toBase58();
  const now = new Date();
  const history = await faucetHistory(db, wallet, new Date(now.getTime() - FAUCET_WINDOW_MS));
  const decision = planFaucetGrants({ walletHistory: history, ipRequestsInWindow: 0, now });
  if (!decision.ok) throw new Error(decision.reason);

  const ids = await insertFaucetRequests(
    db,
    decision.grants.map((g) => ({ wallet, ipHash: 'ops', kind: g.kind, amount: g.amount })),
  );
  console.log(`Faucet für ${wallet}: ${decision.grants.map((g) => `${g.amount} ${g.kind}`).join(', ')} (rows ${ids.join(',')})`);
  await faucetJob.run({ db } as never, { ids });
  for (const r of await getFaucetRequests(db, ids)) console.log(`  ${r.kind}: ${r.status} ${r.signature ?? r.error ?? ''}`);

  const conn = new Connection(solanaDevnetRpcUrl(), 'confirmed');
  const owner = new PublicKey(wallet);
  const sol = (await conn.getBalance(owner)) / LAMPORTS_PER_SOL;
  let usdc = 0;
  if (env.TEST_USDC_MINT) {
    const accounts = await conn.getParsedTokenAccountsByOwner(owner, { mint: new PublicKey(env.TEST_USDC_MINT) });
    usdc = accounts.value.reduce((s, a) => s + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
  }
  console.log(`Devnet-Saldo: ${sol} SOL, ${usdc} USDC`);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
