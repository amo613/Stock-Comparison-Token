// Devnet: Protokoll-Liquidität in den LP-Vault legen (Test-USDC minten + deposit_lp
// mit dem Payer-Key). Ohne LP-Kapital lehnt das Programm jeden Open ab (OI-Cap = 0).
//   npx tsx scripts/perp-seed-vault.ts [USDC, default 100000]
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { Connection, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { env, solanaDevnetRpcUrl } from '../packages/shared/src/env.ts';
import { sharesForDeposit } from '../packages/shared/src/perp/math.ts';
import {
  bn,
  configPda,
  createPerpProgram,
  feeVaultPda,
  fromE6,
  liquidityVaultPda,
  lpPositionPda,
  lpVaultPda,
} from '../packages/shared/src/perp/program.ts';
import { toVaultState, vaultLike } from '../packages/shared/src/perp/state.ts';
import { sendAndConfirmByPolling } from '../packages/shared/src/solana/confirm.ts';
import { loadPayer } from '../packages/shared/src/solana/payer.ts';

const main = async () => {
  const amount = BigInt(Math.round(Number(process.argv[2] ?? '100000') * 1e6));
  if (!env.TEST_USDC_MINT) throw new Error('TEST_USDC_MINT fehlt');
  const mint = new PublicKey(env.TEST_USDC_MINT);
  const payer = loadPayer();
  const connection = new Connection(solanaDevnetRpcUrl(), 'confirmed');
  const program = createPerpProgram(connection, payer);
  const vaultAcc = await program.account.lpVault.fetch(lpVaultPda());
  const vault = vaultLike(toVaultState(vaultAcc as unknown as Record<string, unknown>));
  const shares = sharesForDeposit(amount, vault);
  if (shares == null) throw new Error('Vault insolvent (NAV ≤ 0) — deposit_lp würde abgelehnt');
  const ata = getAssociatedTokenAddressSync(mint, payer.publicKey, true);

  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, ata, payer.publicKey, mint),
    createMintToInstruction(mint, ata, payer.publicKey, amount),
    await program.methods
      .depositLp(bn(amount), bn((shares * 99n) / 100n))
      .accountsStrict({
        depositor: payer.publicKey,
        config: configPda(),
        lpVault: lpVaultPda(),
        lpPosition: lpPositionPda(payer.publicKey),
        liquidityVault: liquidityVaultPda(),
        feeVault: feeVaultPda(),
        depositorUsdc: ata,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .instruction(),
  );
  const sig = await sendAndConfirmByPolling(connection, tx, [payer]);
  const after = await program.account.lpVault.fetch(lpVaultPda());
  console.log(`deposit_lp ${fromE6(amount)} USDC vom Payer: ${sig}`);
  console.log(`vault: owned ${fromE6(after.ownedLiquidityUsd)} USDC · shares ${fromE6(after.totalShares)}`);
};

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
