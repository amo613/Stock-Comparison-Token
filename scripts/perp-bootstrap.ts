// Perp-Programm auf Devnet bootstrappen — idempotent (Devnet-Resets, Kapitel 2 §5):
// Config (Admin = Oracle = Payer-Key, Treasury = USDC-Konto des Config-PDA), LP-Vault,
// ein Market-Account je perp_market-Zeile (Parameter aus shared/perp/params).
// Treasury NIE auf das ATA eines Wallets legen, das selbst handelt: open/close reichen
// trader_usdc UND treasury_usdc mutable ein — dasselbe Konto ⇒ Anchor 2040
// (ConstraintDuplicateMutableAccount). Ist am 03.09.2026 mit dem Payer-Wallet passiert.
//   npx tsx scripts/perp-bootstrap.ts                  anlegen, was fehlt + Status drucken
//   npx tsx scripts/perp-bootstrap.ts --activate       zusätzlich pausierte Märkte mit erstem Publish aktivieren
//   npx tsx scripts/perp-bootstrap.ts --update-params  Kapitel-3-Parameter (shared/perp/params) auf alle Märkte schreiben
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { Connection, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, type TransactionInstruction } from '@solana/web3.js';
import { getDb } from '../packages/shared/src/db/client.ts';
import { listActivePerpMarkets } from '../packages/shared/src/db/queries/perp.ts';
import { env, solanaDevnetRpcUrl } from '../packages/shared/src/env.ts';
import { FEE_SPLIT, MARKET_PARAMS, VAULT_PARAMS } from '../packages/shared/src/perp/params.ts';
import {
  MARKET_STATUS,
  MARKET_TYPE,
  PERP_PROGRAM_ID,
  collateralVaultPda,
  configPda,
  createPerpProgram,
  feeVaultPda,
  fromE6,
  insuranceVaultPda,
  liquidityVaultPda,
  lpVaultPda,
  marketPda,
  symbolBytes,
} from '../packages/shared/src/perp/program.ts';
import { sendAndConfirmByPolling } from '../packages/shared/src/solana/confirm.ts';
import { loadPayer } from '../packages/shared/src/solana/payer.ts';

const STATUS_LABEL = ['active', 'reduce_only', 'paused', 'settlement'] as const;

const main = async () => {
  const activate = process.argv.includes('--activate');
  const updateParams = process.argv.includes('--update-params');
  if (!env.TEST_USDC_MINT) throw new Error('TEST_USDC_MINT fehlt (scripts/create-test-usdc-mint.ts)');
  const usdcMint = new PublicKey(env.TEST_USDC_MINT);
  const payer = loadPayer();
  const connection = new Connection(solanaDevnetRpcUrl(), 'confirmed');
  const program = createPerpProgram(connection, payer);
  const db = getDb();

  const balance = await connection.getBalance(payer.publicKey);
  console.log(`Programm ${PERP_PROGRAM_ID.toBase58()} · Payer ${payer.publicKey.toBase58()} · ${balance / LAMPORTS_PER_SOL} SOL`);
  if (!(await connection.getAccountInfo(PERP_PROGRAM_ID))?.executable) throw new Error('Programm ist nicht deployt (DEPLOY.md)');

  const send = async (label: string, ixs: TransactionInstruction[]) => {
    const sig = await sendAndConfirmByPolling(connection, new Transaction().add(...ixs), [payer]);
    console.log(`  ${label}: ${sig}`);
  };

  // 1) Treasury = USDC-ATA des Config-PDA (idempotent, Rent zahlt der Payer) + Config
  const treasury = getAssociatedTokenAddressSync(usdcMint, configPda(), true);
  const config = await program.account.config.fetchNullable(configPda());
  if (!config) {
    await send('init_config', [
      createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, treasury, configPda(), usdcMint),
      await program.methods
        .initConfig(FEE_SPLIT.protocolBps, FEE_SPLIT.insuranceBps)
        .accountsStrict({
          admin: payer.publicKey,
          config: configPda(),
          usdcMint,
          treasuryUsdc: treasury,
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    ]);
  } else {
    console.log(`  config vorhanden · admin ${config.admin.toBase58()} · oracle ${config.oracleAuthority.toBase58()}${config.paused ? ' · PAUSED' : ''}`);
    if (!config.admin.equals(payer.publicKey)) console.warn('  ⚠ Payer ist nicht Admin — Märkte anlegen/aktivieren wird scheitern');
    if (config.treasuryUsdc.equals(getAssociatedTokenAddressSync(usdcMint, payer.publicKey, true))) {
      console.warn('  ⚠ Treasury ist das Payer-ATA — Trades des Payer-Wallets scheitern mit 2040; update_config auf das Config-PDA-ATA');
    }
  }

  // 2) LP-Vault
  if (!(await program.account.lpVault.fetchNullable(lpVaultPda()))) {
    await send('init_lp_vault', [
      await program.methods
        .initLpVault(VAULT_PARAMS.devnet)
        .accountsStrict({
          admin: payer.publicKey,
          config: configPda(),
          lpVault: lpVaultPda(),
          usdcMint,
          liquidityVault: liquidityVaultPda(),
          collateralVault: collateralVaultPda(),
          insuranceVault: insuranceVaultPda(),
          feeVault: feeVaultPda(),
          tokenProgram: new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    ]);
  } else {
    console.log('  lp_vault vorhanden');
  }

  // 3) Märkte aus perp_market (active/reduce_only) — fehlende anlegen, 4 je Tx
  const rows = await listActivePerpMarkets(db);
  const existing = await program.account.market.fetchMultiple(rows.map((r) => marketPda(r.id)));
  const missing = rows.filter((_, i) => !existing[i]);
  for (let i = 0; i < missing.length; i += 4) {
    const slice = missing.slice(i, i + 4);
    await send(
      `create_market ${slice.map((r) => `${r.id}=${r.symbol}`).join(', ')}`,
      await Promise.all(
        slice.map((r) =>
          program.methods
            .createMarket(r.id, symbolBytes(r.symbol), MARKET_TYPE[r.marketType], MARKET_PARAMS[r.marketType])
            .accountsStrict({ admin: payer.publicKey, config: configPda(), market: marketPda(r.id), systemProgram: SystemProgram.programId })
            .instruction(),
        ),
      ),
    );
  }

  // 3b) Optional Parameter nachziehen (neue Felder wie max_skew_bps auf Alt-Konten, 4 je Tx)
  if (updateParams) {
    const existingRows = rows.filter((_, i) => existing[i] || missing.includes(rows[i]!));
    for (let i = 0; i < existingRows.length; i += 4) {
      const slice = existingRows.slice(i, i + 4);
      await send(
        `update_market_params ${slice.map((r) => r.symbol).join(', ')}`,
        await Promise.all(
          slice.map((r) =>
            program.methods
              .updateMarketParams(MARKET_PARAMS[r.marketType])
              .accountsStrict({ admin: payer.publicKey, config: configPda(), market: marketPda(r.id) })
              .instruction(),
          ),
        ),
      );
    }
  }

  // 4) Optional aktivieren: nur pausierte Märkte, die schon einen Index haben (sonst NeverPublished)
  const markets = await program.account.market.fetchMultiple(rows.map((r) => marketPda(r.id)));
  if (activate) {
    const toActivate = rows.filter((_, i) => {
      const m = markets[i];
      return m && m.status === MARKET_STATUS.PAUSED && Number(m.indexTs) > 0;
    });
    if (toActivate.length > 0) {
      await send(
        `set_market_status active ${toActivate.map((r) => r.symbol).join(', ')}`,
        await Promise.all(
          toActivate.map((r) =>
            program.methods
              .setMarketStatus(MARKET_STATUS.ACTIVE)
              .accountsStrict({ admin: payer.publicKey, config: configPda(), market: marketPda(r.id) })
              .instruction(),
          ),
        ),
      );
    } else {
      console.log('  nichts zu aktivieren (kein pausierter Markt mit Index — läuft der Publisher?)');
    }
  }

  // 5) Status
  const final = await program.account.market.fetchMultiple(rows.map((r) => marketPda(r.id)));
  console.log('\n id  symbol       type          status       index          seq   session');
  rows.forEach((r, i) => {
    const m = final[i];
    const line = m
      ? `${STATUS_LABEL[m.status]?.padEnd(12)} ${fromE6(m.indexPrice).toFixed(4).padStart(12)} ${String(m.seq).padStart(6)}   ${m.session}`
      : 'FEHLT';
    console.log(` ${String(r.id).padStart(2)}  ${r.symbol.padEnd(12)} ${r.marketType.padEnd(13)} ${line}`);
  });
  const vault = await program.account.lpVault.fetch(lpVaultPda());
  console.log(`\n vault: owned ${fromE6(vault.ownedLiquidityUsd)} USDC · shares ${fromE6(vault.totalShares)} · locked ${fromE6(vault.totalLockedUsd)} · insurance ${fromE6(vault.insuranceUsd)} · fee pool ${fromE6(vault.feePoolUsd)}`);
};

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
