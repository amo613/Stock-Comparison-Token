// Vault-Snapshot (PERP-CONCEPT A.5: NAV-Chart, 7d-APR) — rein: LpVault-DTO → Zeile.
import type { PerpVaultSnapshotInsert } from '@ssc/shared/db/queries/perp';
import { e6ToDecimal } from '@ssc/shared/perp/constants';
import { navUsd, sharePriceE6, utilizationBps } from '@ssc/shared/perp/math';
import { vaultLike, type VaultState } from '@ssc/shared/perp/state';

export const SNAPSHOT_MS = 5 * 60_000;

export const snapshotRow = (vault: VaultState, ts: Date): PerpVaultSnapshotInsert => {
  const v = vaultLike(vault);
  return {
    ts,
    navUsd: e6ToDecimal(navUsd(v)),
    sharePrice: e6ToDecimal(sharePriceE6(v)),
    ownedUsd: e6ToDecimal(v.ownedLiquidityUsd),
    lockedUsd: e6ToDecimal(v.totalLockedUsd),
    tradersPnlUsd: e6ToDecimal(v.tradersPnlCache),
    feePoolUsd: e6ToDecimal(v.feePoolUsd),
    insuranceUsd: e6ToDecimal(BigInt(vault.insuranceUsd)),
    totalShares: e6ToDecimal(v.totalShares),
    accFeePerShare: v.accFeePerShare.toString(),
    cumFeesUsd: e6ToDecimal(BigInt(vault.cumFeesUsd)),
    cumBorrowFeesUsd: e6ToDecimal(BigInt(vault.cumBorrowFeesUsd)),
    utilizationBps: utilizationBps(v),
  };
};
