'use client';
// LP-Vault (PERP-CONCEPT A.5, E7–E9): Einzahlen, Abheben nach Sperre, Fees
// jederzeit abholen. Drei ehrliche Zahlen je LP: Einlage, aktueller Wert,
// abholbare Fees. Rechnung rein aus shared/perp/math, Signieren über den Dienst.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  lpPositionValue,
  navUsd,
  pendingLpFees,
  sharePriceE6,
  sharesForDeposit,
  utilizationBps,
  withdrawQuote,
} from '@ssc/shared/perp/math';
import { vaultLike, type LpPositionState, type VaultState } from '@ssc/shared/perp/state';
import { solscanTx } from '../../lib/cluster.ts';
import { fmtDate } from '../../lib/fmt.ts';
import { privyService } from '../../lib/privy-service.ts';
import { fmtE6, parseE6 } from './amounts.ts';
import { apiHeaders, runPerpTx, type ExecuteStep } from './execute.ts';

type Mode = 'deposit' | 'withdraw';
type Phase = { step: 'idle' } | { step: ExecuteStep } | { step: 'done'; signature: string } | { step: 'error'; message: string };

const REFRESH_MS = 20_000;
/** Toleranz für min_shares_out / min_amount_out: 1 % gegen Kursbewegung zwischen Vorschau und Ausführung. */
const TOLERANCE_BPS = 100n;

const Stat = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div>
    <div className="label">{label}</div>
    <div className="value">{value}</div>
    {hint && (
      <div className="faint" style={{ fontSize: 10.5 }}>
        {hint}
      </div>
    )}
  </div>
);

export function VaultPanel({
  initialVault,
  initialLp,
  viewerAddress,
  apr,
  chart,
  feeOrigin,
}: {
  initialVault: VaultState | null;
  initialLp: LpPositionState | null;
  viewerAddress: string | null;
  /** 7d-APR aus Fees (RSC aus Snapshots), null ohne ausreichende Historie */
  apr: { pct: number; spanDays: number } | null;
  /** NAV-Chart und Fee-Herkunft kommen vom RSC (Snapshots/Fills) */
  chart?: ReactNode;
  feeOrigin?: ReactNode;
}) {
  const [vault, setVault] = useState(initialVault);
  const [lp, setLp] = useState(initialLp);
  const [mode, setMode] = useState<Mode>('deposit');
  const [amount, setAmount] = useState('100');
  const [phase, setPhase] = useState<Phase>({ step: 'idle' });
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/perp/state');
      if (res.ok) {
        const json = (await res.json()) as { vault: VaultState | null };
        setVault(json.vault);
      }
      if (viewerAddress) {
        const pos = await fetch('/api/perp/positions', { headers: await apiHeaders() });
        if (pos.ok) {
          const json = (await pos.json()) as { lpPositions: LpPositionState[] };
          setLp(json.lpPositions.find((p) => p.owner === viewerAddress) ?? null);
        }
      }
    } catch {
      /* nächster Tick */
    }
    setNow(Math.floor(Date.now() / 1000));
  }, [viewerAddress]);

  useEffect(() => {
    const t = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(t);
  }, [refresh]);

  const v = vault ? vaultLike(vault) : null;
  const input = parseE6(amount);
  const shares = lp ? BigInt(lp.shares) : 0n;
  const value = v && lp ? lpPositionValue(shares, v) : null;
  const claimable = v && lp ? pendingLpFees(v, shares, BigInt(lp.feeCheckpoint)) : null;
  const locked = lp ? lp.unlockTs > now : false;

  const depositShares = useMemo(() => (v && input && input > 0n ? sharesForDeposit(input, v) : null), [v, input]);
  const withdrawShares = useMemo(() => {
    // Eingabe in USDC → Anteile zum aktuellen Anteilspreis, gedeckelt auf den Bestand
    if (!v || !input || input <= 0n || shares === 0n) return null;
    const price = sharePriceE6(v);
    if (price === 0n) return null;
    const want = (input * 1_000_000n) / price;
    return want > shares ? shares : want;
  }, [v, input, shares]);
  const wq = useMemo(() => (v && withdrawShares ? withdrawQuote(withdrawShares, v) : null), [v, withdrawShares]);

  const busy = phase.step === 'building' || phase.step === 'signing' || phase.step === 'sending';
  const minDeposit = vault ? BigInt(vault.minDepositUsd) : 0n;
  const firstDepositMin = v && v.totalShares === 0n ? 100_000_000n : 0n;

  const run = async (body: Parameters<typeof runPerpTx>[0]) => {
    try {
      const signature = await runPerpTx(body, (step) => setPhase({ step }));
      setPhase({ step: 'done', signature });
      await refresh();
    } catch (err) {
      setPhase({ step: 'error', message: err instanceof Error ? err.message : 'Failed' });
    }
  };

  const submit = async () => {
    if (!viewerAddress) {
      const result = await privyService.signIn().catch(() => 'cancelled' as const);
      if (result === 'signed-in') window.location.reload();
      return;
    }
    if (!input || input <= 0n) return;
    if (mode === 'deposit') {
      if (!depositShares) return;
      await run({ kind: 'lp_deposit', address: viewerAddress, amountUsd: input.toString(), minSharesOut: ((depositShares * (10_000n - TOLERANCE_BPS)) / 10_000n).toString() });
    } else {
      if (!withdrawShares || !wq) return;
      await run({ kind: 'lp_withdraw', address: viewerAddress, shares: withdrawShares.toString(), minAmountOut: ((wq.payout * (10_000n - TOLERANCE_BPS)) / 10_000n).toString() });
    }
  };

  const claim = async () => {
    if (!viewerAddress) return;
    await run({ kind: 'lp_claim', address: viewerAddress });
  };

  const depositBlocked =
    !input || input <= 0n
      ? 'Enter an amount.'
      : input < minDeposit
        ? `Minimum deposit ${fmtE6(minDeposit, 0)} USDC.`
        : input < firstDepositMin
          ? 'First deposit into the vault must be at least 100 USDC.'
          : v && depositShares == null
            ? 'Vault NAV is not positive — deposits are blocked until it recovers.'
            : null;
  const withdrawBlocked = shares === 0n ? 'Nothing deposited from this wallet.' : locked ? `Locked until ${lp ? fmtDate(new Date(lp.unlockTs * 1000)) : '—'} ${lp ? new Date(lp.unlockTs * 1000).toLocaleTimeString('en-US') : ''}.` : !wq ? 'Enter an amount.' : !wq.withinGate ? `Only $${fmtE6(wq.free, 0)} is free right now — the rest backs open positions.` : null;
  const blocked = mode === 'deposit' ? depositBlocked : withdrawBlocked;

  return (
    <>
      <div className="statstrip" style={{ marginTop: 16 }}>
        <Stat label="NAV" value={v ? `$${fmtE6(navUsd(v), 0)}` : '—'} hint={vault ? `insurance $${fmtE6(vault.insuranceUsd, 0)}` : 'on-chain state unavailable'} />
        <Stat label="Share price" value={v ? `$${fmtE6(sharePriceE6(v), 4)}` : '—'} />
        <Stat label="Utilization" value={v ? `${(utilizationBps(v) / 100).toFixed(0)} %` : '—'} hint={vault ? `opens up to ${vault.maxUtilizationOpenBps / 100} %` : undefined} />
        <Stat
          label={apr ? `APR (${Math.round(apr.spanDays)}d, from fees)` : 'APR (7d, from fees)'}
          value={apr ? `${apr.pct.toFixed(1)} %` : '—'}
          hint={apr ? 'past-based, no promise' : 'not enough history yet (needs ≥ 1 day of snapshots)'}
        />
        <Stat label="Fees earned (total)" value={vault ? `$${fmtE6(vault.cumFeesUsd)}` : '—'} hint={vault ? `borrow fees $${fmtE6(vault.cumBorrowFeesUsd)}` : undefined} />
      </div>

      <div className="asset-layout" data-side="true" style={{ marginTop: 16 }}>
        <div style={{ minWidth: 0 }}>
          <div className="panel" style={{ padding: '14px 18px', fontSize: 13 }}>
            <p className="muted" style={{ margin: 0 }}>
              The vault is the counterparty of every trader. Trader profits are vault losses, trader losses and all fees are vault income.
              Deposits are locked for {vault ? (vault.lockSeconds >= 86_400 ? `${Math.round(vault.lockSeconds / 86_400)} days` : `${Math.round(vault.lockSeconds / 60)} minutes`) : '—'} after each deposit; withdrawals are then immediate up to the free capital.
              Fees are claimable at any time, even during the lock. Past fees are no promise.
            </p>
          </div>

          {chart}

          <div className="panel" style={{ marginTop: 16, overflow: 'hidden' }}>
            <div className="hairline-b" style={{ padding: '12px 18px' }}>
              <span className="label">Your position</span>
            </div>
            <div className="statstrip" style={{ border: 'none', borderRadius: 0 }}>
              <Stat label="Deposited" value={lp ? `$${fmtE6(lp.principalUsd)}` : '—'} hint={lp ? `${fmtE6(lp.shares)} shares` : viewerAddress ? 'no deposit yet' : 'sign in to see'} />
              <Stat label="Current value" value={value != null ? `$${fmtE6(value)}` : '—'} hint={lp && value != null ? `${value >= BigInt(lp.principalUsd) ? '+' : ''}$${fmtE6(value - BigInt(lp.principalUsd))} vs. deposited` : undefined} />
              <Stat label="Claimable fees" value={claimable != null ? `$${fmtE6(claimable, 4)}` : '—'} hint={lp ? `claimed so far $${fmtE6(lp.feesClaimedUsd, 4)}` : undefined} />
              <Stat label="Unlock" value={lp ? (locked ? fmtDate(new Date(lp.unlockTs * 1000)) : 'now') : '—'} hint={lp && locked ? new Date(lp.unlockTs * 1000).toLocaleTimeString('en-US') : undefined} />
            </div>
            {viewerAddress && lp && (
              <div style={{ padding: '10px 18px' }}>
                <button type="button" className="btn btn-ghost" style={{ padding: '5px 12px', fontSize: 12 }} disabled={busy || !claimable || claimable === 0n} onClick={() => void claim()}>
                  Claim fees
                </button>
              </div>
            )}
          </div>

          {feeOrigin}
        </div>

        <aside className="asset-side">
          <div className="panel" style={{ padding: '14px 16px', fontSize: 13 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              {(['deposit', 'withdraw'] as Mode[]).map((m) => (
                <button key={m} type="button" className="chip" data-active={String(mode === m)} onClick={() => setMode(m)}>
                  {m === 'deposit' ? 'Deposit' : 'Withdraw'}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>
              <span className="label" style={{ flex: '0 0 52px' }}>
                Amount
              </span>
              <input className="input mono" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount in USDC" style={{ flex: 1 }} />
              <span className="faint" style={{ fontSize: 12 }}>
                USDC
              </span>
            </div>
            <div className="hairline-t" style={{ marginTop: 12, paddingTop: 10, fontSize: 12.5 }}>
              {mode === 'deposit' ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="faint">You receive</span>
                    <span className="mono">{depositShares != null ? `≈ ${fmtE6(depositShares)} shares` : '—'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3 }}>
                    <span className="faint">Share price</span>
                    <span className="mono">{v ? `$${fmtE6(sharePriceE6(v), 4)}` : '—'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3 }}>
                    <span className="faint">Lock</span>
                    <span className="mono">{vault ? (vault.lockSeconds >= 86_400 ? `${Math.round(vault.lockSeconds / 86_400)} d` : `${Math.round(vault.lockSeconds / 60)} min`) : '—'} from now</span>
                  </div>
                </>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="faint">Shares</span>
                    <span className="mono">{withdrawShares != null ? fmtE6(withdrawShares) : '—'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3 }}>
                    <span className="faint">Fee (stays in vault)</span>
                    <span className="mono">{wq ? `$${fmtE6(wq.fee, 4)} (0.1 %)` : '—'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3 }}>
                    <span className="faint">You receive</span>
                    <span className="mono">{wq ? `$${fmtE6(wq.payout)}` : '—'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3 }}>
                    <span className="faint">Free capital now</span>
                    <span className="mono">{wq ? `$${fmtE6(wq.free, 0)}` : v ? `$${fmtE6(v.ownedLiquidityUsd - v.totalLockedUsd, 0)}` : '—'}</span>
                  </div>
                </>
              )}
            </div>
            {viewerAddress && blocked && (
              <p className="faint" style={{ margin: '8px 0 0', fontSize: 12 }}>
                {blocked}
              </p>
            )}
            <button type="button" className="btn" style={{ width: '100%', marginTop: 10 }} disabled={viewerAddress ? busy || !!blocked : busy} onClick={() => void submit()}>
              {!viewerAddress
                ? 'Sign in to deposit'
                : busy
                  ? phase.step === 'signing'
                    ? 'Waiting for signature …'
                    : 'Working …'
                  : mode === 'deposit'
                    ? `Deposit ${input ? fmtE6(input) : '0'} USDC`
                    : `Withdraw ${wq ? fmtE6(wq.payout) : '0'} USDC`}
            </button>
            {phase.step === 'done' && (
              <p className="mono" style={{ margin: '8px 0 0', fontSize: 12 }}>
                Done ·{' '}
                <a href={solscanTx(phase.signature)} target="_blank" rel="noreferrer" style={{ color: 'var(--violet)' }}>
                  {phase.signature.slice(0, 8)}… ↗
                </a>
              </p>
            )}
            {phase.step === 'error' && (
              <p className="neg" style={{ margin: '8px 0 0', fontSize: 12 }}>
                {phase.message}
              </p>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
