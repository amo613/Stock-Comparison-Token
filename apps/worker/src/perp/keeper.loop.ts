// Liquidations-Keeper (PERP-CONCEPT Kapitel 1 §2.5, permissionless): alle 15 s
// alle Positionen lesen, Equity gegen Maintenance rechnen (shared/perp/math,
// dieselben Formeln wie on-chain) und liquidieren, was darunter liegt. Das
// Programm ist die letzte Instanz (NotLiquidatable/SessionClosed/IndexStale
// werden geloggt, nie umgangen). Keeper-Anteil (30 % der Penalty) landet im
// USDC-Konto des Payer-Keys. Bestätigung per Polling.
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { Connection, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { env, solanaDevnetRpcUrl } from '@ssc/shared/env';
import { recordFillsFromChain } from '@ssc/shared/perp/fills';
import { equity, maintenanceRequired, pnl } from '@ssc/shared/perp/math';
import {
  collateralVaultPda,
  configPda,
  createPerpProgram,
  feeVaultPda,
  insuranceVaultPda,
  liquidityVaultPda,
  lpVaultPda,
  SESSION,
  type PerpProgram,
} from '@ssc/shared/perp/program';
import { marketParams, positionLike, toMarketState, toPositionState, type MarketState, type PositionState } from '@ssc/shared/perp/state';
import { sendAndConfirmByPolling } from '@ssc/shared/solana/confirm';
import { loadPayer } from '@ssc/shared/solana/payer';
import { sleep } from '../sleep.ts';
import type { LoopDef } from '../types.ts';

const TICK_MS = 15_000;
const IDLE_MS = 60_000;

/** Liquidierbar = Equity < Maintenance auf dem aktuellen Index — nur in Handelssessions mit frischem Index. */
export const isLiquidatable = (position: PositionState, market: MarketState, nowSec: number): boolean => {
  if (market.session !== SESSION.RTH && market.session !== SESSION.OFF_HOURS) return false;
  if (market.indexTs === 0 || nowSec - market.indexTs > market.params.maxIndexAgeCloseSec) return false;
  const p = positionLike(position);
  if (p.sizeUnits <= 0n) return false;
  const price = BigInt(market.indexPrice);
  if (price <= 0n) return false;
  const params = marketParams(market);
  return equity(p.collateralUsd, pnl(p.side, p.sizeUnits, p.costUsd, price)) < maintenanceRequired(p.sizeUnits, price, params);
};

const liquidate = async (
  program: PerpProgram,
  connection: Connection,
  cfg: { usdcMint: PublicKey; treasuryUsdc: PublicKey },
  position: PositionState,
  market: PublicKey,
) => {
  const payer = loadPayer();
  const owner = new PublicKey(position.owner);
  const ix = await program.methods
    .liquidate()
    .accountsStrict({
      liquidator: payer.publicKey,
      config: configPda(),
      lpVault: lpVaultPda(),
      market,
      position: new PublicKey(position.address),
      positionOwner: owner,
      usdcMint: cfg.usdcMint,
      ownerUsdc: getAssociatedTokenAddressSync(cfg.usdcMint, owner, true),
      liquidatorUsdc: getAssociatedTokenAddressSync(cfg.usdcMint, payer.publicKey, true),
      collateralVault: collateralVaultPda(),
      liquidityVault: liquidityVaultPda(),
      feeVault: feeVaultPda(),
      insuranceVault: insuranceVaultPda(),
      treasuryUsdc: cfg.treasuryUsdc,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  return sendAndConfirmByPolling(connection, new Transaction().add(ix), [payer]);
};

export const keeperLoop: LoopDef = {
  name: 'perp-keeper',
  async run(ctx, signal) {
    if (!env.SOLANA_PAYER_SECRET_KEY) {
      console.warn('[keeper] SOLANA_PAYER_SECRET_KEY fehlt — Keeper bleibt aus');
      return;
    }
    const payer = loadPayer();
    const connection = new Connection(solanaDevnetRpcUrl(), 'confirmed');
    const program = createPerpProgram(connection, payer);

    let cfg: { usdcMint: PublicKey; treasuryUsdc: PublicKey } | null = null;
    while (!signal.aborted && !cfg) {
      const acc = await program.account.config.fetchNullable(configPda()).catch(() => null);
      if (acc) cfg = { usdcMint: acc.usdcMint, treasuryUsdc: acc.treasuryUsdc };
      else {
        console.warn('[keeper] kein Config-Account on-chain (scripts/perp-bootstrap.ts) — idle');
        await sleep(IDLE_MS, signal);
      }
    }
    if (!cfg) return;

    // Keeper-USDC-Konto einmalig anlegen (Penalty-Anteil). Ein RPC-Schluckauf hier darf
    // nicht den ganzen Worker beenden (index.ts bricht bei einem abgestürzten Loop alle ab).
    const keeperUsdc = getAssociatedTokenAddressSync(cfg.usdcMint, payer.publicKey, true);
    while (!signal.aborted) {
      try {
        if (!(await connection.getAccountInfo(keeperUsdc))) {
          const tx = new Transaction().add(createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, keeperUsdc, payer.publicKey, cfg.usdcMint));
          await sendAndConfirmByPolling(connection, tx, [payer]);
          console.log(`[keeper] USDC-Konto angelegt ${keeperUsdc.toBase58()}`);
        }
        break;
      } catch (err) {
        console.warn('[keeper] USDC-Konto noch nicht bereit — neuer Versuch in 60 s:', err instanceof Error ? err.message : err);
        await sleep(IDLE_MS, signal);
      }
    }
    if (signal.aborted) return;
    console.log(`[keeper] aktiv als ${payer.publicKey.toBase58()}`);

    while (!signal.aborted) {
      const started = Date.now();
      try {
        const [markets, positions] = await Promise.all([program.account.market.all(), program.account.position.all()]);
        const byMarket = new Map(markets.map((m) => [m.publicKey.toBase58(), toMarketState(m.account as unknown as Record<string, unknown>)] as const));
        const nowSec = Math.floor(Date.now() / 1000);
        for (const row of positions) {
          const position = toPositionState(row.publicKey, row.account as unknown as Record<string, unknown>);
          const market = byMarket.get(position.market);
          if (!market || !isLiquidatable(position, market, nowSec)) continue;
          try {
            const signature = await liquidate(program, connection, cfg, position, new PublicKey(position.market));
            console.log(`[keeper] liquidiert ${market.symbol} ${position.owner.slice(0, 6)}… ${signature}`);
            // Historie (perp_fill) aus den Events der bestätigten Tx — ein Fehler hier ändert nichts an der Liquidation.
            await recordFillsFromChain(connection, ctx.db, signature).catch((err) => console.warn('[keeper] Fill nicht gespeichert:', err));
          } catch (err) {
            // NotLiquidatable/SessionClosed/IndexStale ⇒ Programm hatte das letzte Wort; nächster Tick.
            console.warn(`[keeper] Liquidation ${market.symbol} ${position.owner.slice(0, 6)}… abgelehnt:`, err instanceof Error ? err.message : err);
          }
        }
      } catch (err) {
        console.error('[keeper] tick failed:', err);
      }
      await sleep(TICK_MS - (Date.now() - started), signal);
    }
  },
};
