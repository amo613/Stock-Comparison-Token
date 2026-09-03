// On-Chain-Zugriff des Webs auf das Perp-Programm (nur Server: RSC + API-Routen).
// Lesen: Market/Vault/Positionen als DTOs (shared/perp/state). Schreiben: NUR
// unsignierte Transaktionen bauen — der Nutzer signiert bei Privy, /api/tx/execute
// sendet (PERP-CONCEPT B.2, Memo-Muster aus Durchgang 1). Kein Key im Web (E4).
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
import { PublicKey, SystemProgram, Transaction, type TransactionInstruction } from '@solana/web3.js';
import {
  bn,
  collateralVaultPda,
  configPda,
  createPerpProgram,
  feeVaultPda,
  insuranceVaultPda,
  liquidityVaultPda,
  lpPositionPda,
  lpVaultPda,
  marketPda,
  positionPda,
  type PerpProgram,
} from '@ssc/shared/perp/program';
import {
  toLpPositionState,
  toMarketState,
  toPositionState,
  toVaultState,
  type LpPositionState,
  type MarketState,
  type PositionState,
  type VaultState,
} from '@ssc/shared/perp/state';
import { getDevnetConnection } from '../../lib/solana.ts';

let _program: PerpProgram | undefined;
const program = (): PerpProgram => (_program ??= createPerpProgram(getDevnetConnection()));

interface ChainConfig {
  usdcMint: PublicKey;
  treasuryUsdc: PublicKey;
  paused: boolean;
}
const CONFIG_TTL_MS = 60_000;
let _config: { at: number; value: ChainConfig } | undefined;
/** Config ändert sich nur per Admin-Ix (Pause, Treasury) — 60 s Cache; null, solange nicht gebootstrappt. */
export const readConfig = async (): Promise<ChainConfig | null> => {
  if (_config && Date.now() - _config.at < CONFIG_TTL_MS) return _config.value;
  const acc = await program().account.config.fetchNullable(configPda());
  if (!acc) return null;
  _config = { at: Date.now(), value: { usdcMint: acc.usdcMint, treasuryUsdc: acc.treasuryUsdc, paused: acc.paused } };
  return _config.value;
};

export const readMarkets = async (marketIds: number[]): Promise<Map<number, MarketState>> => {
  if (marketIds.length === 0) return new Map();
  const accounts = await program().account.market.fetchMultiple(marketIds.map(marketPda));
  const out = new Map<number, MarketState>();
  accounts.forEach((acc, i) => {
    if (acc) out.set(marketIds[i]!, toMarketState(acc as unknown as Record<string, unknown>));
  });
  return out;
};

export const readVault = async (): Promise<VaultState | null> => {
  const acc = await program().account.lpVault.fetchNullable(lpVaultPda());
  return acc ? toVaultState(acc as unknown as Record<string, unknown>) : null;
};

/** Alle offenen Positionen eines Wallets (Discriminator + owner-memcmp, Offset 8). */
export const readPositions = async (owner: PublicKey): Promise<PositionState[]> => {
  const rows = await program().account.position.all([{ memcmp: { offset: 8, bytes: owner.toBase58() } }]);
  return rows
    .map((r) => toPositionState(r.publicKey, r.account as unknown as Record<string, unknown>))
    .filter((p) => BigInt(p.sizeUnits) > 0n);
};

export const readLpPosition = async (owner: PublicKey): Promise<LpPositionState | null> => {
  const acc = await program().account.lpPosition.fetchNullable(lpPositionPda(owner));
  return acc ? toLpPositionState(acc as unknown as Record<string, unknown>) : null;
};

// ---- Transaktionen bauen (unsigniert, Fee zahlt der Nutzer) --------------------

const vaultAccounts = (cfg: ChainConfig) => ({
  collateralVault: collateralVaultPda(),
  liquidityVault: liquidityVaultPda(),
  feeVault: feeVaultPda(),
  insuranceVault: insuranceVaultPda(),
  treasuryUsdc: cfg.treasuryUsdc,
  tokenProgram: TOKEN_PROGRAM_ID,
});

const userUsdc = (cfg: ChainConfig, user: PublicKey) => getAssociatedTokenAddressSync(cfg.usdcMint, user, true);

/** Auszahlungsziel muss existieren — idempotent anlegen (Rent zahlt der Nutzer, nur beim ersten Mal). */
const ensureUsdcAta = (cfg: ChainConfig, user: PublicKey): TransactionInstruction =>
  createAssociatedTokenAccountIdempotentInstruction(user, userUsdc(cfg, user), user, cfg.usdcMint);

const withBlockhash = async (user: PublicKey, ixs: TransactionInstruction[]) => {
  const { blockhash, lastValidBlockHeight } = await getDevnetConnection().getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: user, recentBlockhash: blockhash });
  tx.add(...ixs);
  return { tx, lastValidBlockHeight };
};

export interface OpenArgs {
  user: PublicKey;
  marketId: number;
  side: number;
  sizeUnits: bigint;
  collateralUsd: bigint;
  priceLimit: bigint;
}

export const buildOpenTx = async (cfg: ChainConfig, a: OpenArgs) => {
  const market = marketPda(a.marketId);
  const ix = await program()
    .methods.openPosition(a.side, bn(a.sizeUnits), bn(a.collateralUsd), bn(a.priceLimit))
    .accountsStrict({
      trader: a.user,
      config: configPda(),
      lpVault: lpVaultPda(),
      market,
      position: positionPda(market, a.user, a.side),
      traderUsdc: userUsdc(cfg, a.user),
      ...vaultAccounts(cfg),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  return withBlockhash(a.user, [ix]);
};

export interface CloseArgs {
  user: PublicKey;
  marketId: number;
  side: number;
  sizeToClose: bigint;
  priceLimit: bigint;
}

export const buildCloseTx = async (cfg: ChainConfig, a: CloseArgs) => {
  const market = marketPda(a.marketId);
  const ix = await program()
    .methods.closePosition(bn(a.sizeToClose), bn(a.priceLimit))
    .accountsStrict({
      trader: a.user,
      config: configPda(),
      lpVault: lpVaultPda(),
      market,
      position: positionPda(market, a.user, a.side),
      traderUsdc: userUsdc(cfg, a.user),
      ...vaultAccounts(cfg),
    })
    .instruction();
  return withBlockhash(a.user, [ensureUsdcAta(cfg, a.user), ix]);
};

export interface CollateralArgs {
  user: PublicKey;
  marketId: number;
  side: number;
  amountUsd: bigint;
}

export const buildCollateralTx = async (cfg: ChainConfig, a: CollateralArgs, direction: 'add' | 'remove') => {
  const market = marketPda(a.marketId);
  const accounts = {
    trader: a.user,
    config: configPda(),
    lpVault: lpVaultPda(),
    market,
    position: positionPda(market, a.user, a.side),
    traderUsdc: userUsdc(cfg, a.user),
    ...vaultAccounts(cfg),
  };
  const method = direction === 'add' ? program().methods.addCollateral(bn(a.amountUsd)) : program().methods.removeCollateral(bn(a.amountUsd));
  const ix = await method.accountsStrict(accounts).instruction();
  return withBlockhash(a.user, direction === 'remove' ? [ensureUsdcAta(cfg, a.user), ix] : [ix]);
};

export const buildLpDepositTx = async (cfg: ChainConfig, user: PublicKey, amountUsd: bigint, minSharesOut: bigint) => {
  const ix = await program()
    .methods.depositLp(bn(amountUsd), bn(minSharesOut))
    .accountsStrict({
      depositor: user,
      config: configPda(),
      lpVault: lpVaultPda(),
      lpPosition: lpPositionPda(user),
      liquidityVault: liquidityVaultPda(),
      feeVault: feeVaultPda(),
      depositorUsdc: userUsdc(cfg, user),
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  return withBlockhash(user, [ix]);
};

export const buildLpWithdrawTx = async (cfg: ChainConfig, user: PublicKey, shares: bigint, minAmountOut: bigint) => {
  const ix = await program()
    .methods.withdrawLp(bn(shares), bn(minAmountOut))
    .accountsStrict({
      owner: user,
      config: configPda(),
      lpVault: lpVaultPda(),
      lpPosition: lpPositionPda(user),
      liquidityVault: liquidityVaultPda(),
      feeVault: feeVaultPda(),
      ownerUsdc: userUsdc(cfg, user),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
  return withBlockhash(user, [ensureUsdcAta(cfg, user), ix]);
};

export const buildLpClaimTx = async (cfg: ChainConfig, user: PublicKey) => {
  const ix = await program()
    .methods.claimLpFees()
    .accountsStrict({
      owner: user,
      config: configPda(),
      lpVault: lpVaultPda(),
      lpPosition: lpPositionPda(user),
      feeVault: feeVaultPda(),
      ownerUsdc: userUsdc(cfg, user),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
  return withBlockhash(user, [ensureUsdcAta(cfg, user), ix]);
};
