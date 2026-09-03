// Vault-Snapshot-Loop (PERP-CONCEPT A.5): alle 5 min das LpVault-Konto lesen und als
// Zeitreihe ablegen — Quelle für NAV-Chart und 7d-APR auf /vault. Ein Fehler kostet
// einen Punkt, nie den Loop.
import { Connection } from '@solana/web3.js';
import { insertVaultSnapshot } from '@ssc/shared/db/queries/perp';
import { solanaDevnetRpcUrl } from '@ssc/shared/env';
import { createPerpProgram, lpVaultPda } from '@ssc/shared/perp/program';
import { toVaultState } from '@ssc/shared/perp/state';
import { sleep } from '../sleep.ts';
import type { LoopDef } from '../types.ts';
import { SNAPSHOT_MS, snapshotRow } from './snapshot.ts';

export const snapshotLoop: LoopDef = {
  name: 'perp-vault-snapshot',
  async run(ctx, signal) {
    const program = createPerpProgram(new Connection(solanaDevnetRpcUrl(), 'confirmed'));
    while (!signal.aborted) {
      const started = Date.now();
      try {
        const acc = await program.account.lpVault.fetchNullable(lpVaultPda());
        if (acc) await insertVaultSnapshot(ctx.db, snapshotRow(toVaultState(acc as unknown as Record<string, unknown>), new Date()));
        else console.warn('[vault-snapshot] kein LpVault on-chain (scripts/perp-bootstrap.ts) — kein Punkt');
      } catch (err) {
        console.error('[vault-snapshot] tick failed:', err);
      }
      await sleep(SNAPSHOT_MS - (Date.now() - started), signal);
    }
  },
};
