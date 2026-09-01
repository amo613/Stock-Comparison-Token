// Multiplikator-Job (plan.md §6): getMultipleAccounts-Polling für Token mit
// Viewern ∪ Top 25 ∪ fällige pending-Multiplikatoren. Decoder (f64 LE!) und
// current/pending-Logik kommen aus shared/solana/multiplier.
import { eq } from 'drizzle-orm';
import { getMultipleAccounts } from '@ssc/shared/clients/rpc';
import { CONFIG_DEFAULTS } from '@ssc/shared/db/queries/config';
import { listActiveTokens } from '@ssc/shared/db/queries/tokens';
import { sharesMultiplierHistory, token } from '@ssc/shared/db/schema';
import {
  currentMultiplier,
  decodeMint,
  pendingMultiplier,
  type DecodedMint,
} from '@ssc/shared/solana/multiplier';
import { topTokensByTraders, type TokenRow } from '../pricing/db.ts';
import { chunk, viewerMints } from '../pricing/signals.ts';
import type { JobDef } from '../types.ts';

/** DB-numeric-String vs f64: unterhalb dieser Schwelle ist es Rundungsrauschen. */
const EPS = 1e-12;
const HOT_TOP_N = 25; // plan.md §6: "Token mit Viewern und Top-25 alle 15 min"
export const MULTIPLIER_SOURCE = 'onchain_scaled_ui';

export interface MultiplierPlan {
  set: Partial<{
    sharesMultiplier: string;
    sharesMultiplierAt: Date;
    multiplierSource: string;
    pendingMultiplier: string | null;
    pendingMultiplierAt: Date | null;
    isToken2022: boolean;
  }>;
  history: { tokenId: number; changedAt: Date; sharesMultiplier: string; source: string } | null;
}

/** Pure Änderungs-Erkennung: was muss am token-Datensatz passieren? null = nichts. */
export const planMultiplierUpdate = (
  row: Pick<TokenRow, 'id' | 'sharesMultiplier' | 'pendingMultiplier' | 'pendingMultiplierAt' | 'isToken2022'>,
  decoded: DecodedMint,
  now = new Date(),
): MultiplierPlan | null => {
  const set: MultiplierPlan['set'] = {};
  let history: MultiplierPlan['history'] = null;

  const cur = currentMultiplier(decoded, now);
  if (Math.abs(Number(row.sharesMultiplier) - cur) > EPS) {
    set.sharesMultiplier = String(cur);
    set.sharesMultiplierAt = now;
    set.multiplierSource = MULTIPLIER_SOURCE;
    history = { tokenId: row.id, changedAt: now, sharesMultiplier: String(cur), source: MULTIPLIER_SOURCE };
  }

  const pend = pendingMultiplier(decoded, now);
  if (pend) {
    const sameValue =
      row.pendingMultiplier != null && Math.abs(Number(row.pendingMultiplier) - pend.value) <= EPS;
    const sameAt = row.pendingMultiplierAt?.getTime() === pend.effectiveAt.getTime();
    if (!sameValue || !sameAt) {
      set.pendingMultiplier = String(pend.value);
      set.pendingMultiplierAt = pend.effectiveAt;
    }
  } else if (row.pendingMultiplier != null || row.pendingMultiplierAt != null) {
    set.pendingMultiplier = null; // wirksam geworden oder zurückgezogen
    set.pendingMultiplierAt = null;
  }

  if (row.isToken2022 !== decoded.isToken2022) set.isToken2022 = decoded.isToken2022;

  return Object.keys(set).length > 0 ? { set, history } : null;
};

export const multiplierJob: JobDef = {
  name: 'multiplier',
  everyMs: (cfg) =>
    (cfg.mult_hot_interval_min ?? CONFIG_DEFAULTS.mult_hot_interval_min) * 60_000,
  async run({ db, redis }) {
    const now = new Date();
    const [active, viewers, top] = await Promise.all([
      listActiveTokens(db),
      viewerMints(redis),
      topTokensByTraders(db, HOT_TOP_N),
    ]);
    const byMint = new Map(active.map((t) => [t.mint, t]));

    // Menge: Viewer ∪ Top-25 ∪ fällige pending-Multiplikatoren (kurz nach
    // Wirksamkeit erneut lesen — darüber laufen Splits, plan.md §6).
    const mints = new Set<string>();
    for (const m of viewers) if (byMint.has(m)) mints.add(m);
    for (const t of top) mints.add(t.mint);
    for (const t of active) {
      if (t.pendingMultiplierAt != null && t.pendingMultiplierAt.getTime() <= now.getTime()) {
        mints.add(t.mint);
      }
    }
    if (mints.size === 0) return;

    for (const batch of chunk([...mints], 100)) {
      const accounts = await getMultipleAccounts(batch);
      for (let i = 0; i < batch.length; i++) {
        const mint = batch[i]!;
        const row = byMint.get(mint);
        const acc = accounts[i];
        if (!row) continue;
        if (!acc) {
          console.error(`[multiplier] mint account not found: ${mint}`);
          continue;
        }
        let plan: MultiplierPlan | null;
        try {
          plan = planMultiplierUpdate(row, decodeMint(acc.data, acc.owner), now);
        } catch (err) {
          console.error(`[multiplier] decode failed for ${mint}:`, err);
          continue;
        }
        if (!plan) continue;
        await db.update(token).set(plan.set).where(eq(token.id, row.id));
        if (plan.history) {
          await db.insert(sharesMultiplierHistory).values(plan.history).onConflictDoNothing();
        }
      }
    }
  },
};
