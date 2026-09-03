'use client';
// Trade-Panel (PERP-CONCEPT A.1/A.2/A.3): rechts auf der Asset-Seite (M1/M3) oder in der
// aufgeklappten Wrapper-Zeile (M2 Konvergenz — „der Datenpunkt wird zum Markt"). Alle
// Zahlen live aus dem perp:-Kanal, Rechnung rein in trade-calc.ts (Programm-Formeln),
// Liquidation VOR dem Klick. Signieren über den Privy-Dienst (kein Hook hier), inline.
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { borrowRateBpsPerHour, cautionMode, overrideActive, utilizationBps } from '@ssc/shared/perp/math';
import { deviationBp, MARKET_STATUS, SESSION, SIDE, toE6 } from '@ssc/shared/perp/constants';
import { sessionFromMessage } from '@ssc/shared/perp/session';
import { capsLike, marketParams, positionLike, vaultLike, type MarketState, type PositionState, type VaultState } from '@ssc/shared/perp/state';
import { isDevnet, solscanTx } from '../../lib/cluster.ts';
import { bpsClass, fmtAge, fmtBps } from '../../lib/fmt.ts';
import { privyService } from '../../lib/privy-service.ts';
import { usePerpIndex } from '../../lib/use-perp-index.ts';
import { e6ToNumber, fmtE6, parseE6 } from './amounts.ts';
import { apiHeaders, runPerpTx, type ExecuteStep } from './execute.ts';
import { convergenceExample, convergenceSide, leverageOptions, REASON_TEXT, SESSION_TEXT, SIDE_LABEL, tradePreview } from './trade-calc.ts';

export interface TradePanelMarket {
  id: number;
  /** Market-PDA (base58) — Positionen referenzieren den Markt darüber */
  address: string;
  symbol: string;
  marketType: 'index' | 'convergence' | 'pre_ipo';
  ticker: string;
  /** M2: der gehandelte Wrapper (Anzeige) */
  tokenSymbol: string | null;
  maxLeverageOpenX10: number;
}

type Phase = { step: 'idle' } | { step: ExecuteStep } | { step: 'done'; signature: string } | { step: 'error'; message: string };

const STATE_REFRESH_MS = 20_000;
const PRE_IPO_ACK_KEY = 'perp-pre-ipo-ack';

const Row = ({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'neg' | 'pos' | 'faint' }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12.5, padding: '3px 0' }}>
    <span className="faint">{label}</span>
    <span className={`mono${tone ? ` ${tone}` : ''}`} style={{ fontWeight: strong ? 600 : 400 }}>
      {value}
    </span>
  </div>
);

const fmtTime = (sec: number) => new Date(sec * 1000).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function TradePanel({
  market,
  initialState,
  initialVault,
  viewerAddress,
  variant = 'side',
}: {
  market: TradePanelMarket;
  initialState: MarketState | null;
  initialVault: VaultState | null;
  /** primäres Solana-Wallet des angemeldeten Nutzers, null ohne Login */
  viewerAddress: string | null;
  /** 'side' = rechte Spalte der Asset-Seite, 'inline' = in der aufgeklappten Wrapper-Zeile (M2) */
  variant?: 'side' | 'inline';
}) {
  const isM2 = market.marketType === 'convergence';
  const [side, setSide] = useState<number>(SIDE.LONG);
  const [sideTouched, setSideTouched] = useState(false);
  const [stake, setStake] = useState(isM2 ? '200' : '250');
  const [leverageX10, setLeverageX10] = useState(20);
  const [chain, setChain] = useState<{ market: MarketState | null; vault: VaultState | null }>({ market: initialState, vault: initialVault });
  const [phase, setPhase] = useState<Phase>({ step: 'idle' });
  const [usdcBalance, setUsdcBalance] = useState<number | null>(null);
  const [positions, setPositions] = useState<PositionState[]>([]);
  const [preIpoAck, setPreIpoAck] = useState(true);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const { indices, connected } = usePerpIndex([market.symbol]);
  const live = indices.get(market.symbol) ?? null;

  // Pre-IPO-Gate (A.3): einmal je Browser bestätigen, dass hinter dem Index Wrapper mit unterschiedlicher Rechtsqualität stehen.
  useEffect(() => {
    if (market.marketType !== 'pre_ipo') return;
    try {
      setPreIpoAck(localStorage.getItem(PRE_IPO_ACK_KEY) === '1');
    } catch {
      setPreIpoAck(false);
    }
  }, [market.marketType]);
  const ackPreIpo = () => {
    try {
      localStorage.setItem(PRE_IPO_ACK_KEY, '1');
    } catch {
      /* Storage blockiert — Bestätigung gilt für diese Sitzung */
    }
    setPreIpoAck(true);
  };

  const refreshChain = useCallback(async () => {
    try {
      const res = await fetch(`/api/perp/state?markets=${market.id}`);
      if (!res.ok) return;
      const json = (await res.json()) as { vault: VaultState | null; markets: Record<string, MarketState> };
      setChain({ market: json.markets[String(market.id)] ?? null, vault: json.vault });
    } catch {
      /* nächster Tick */
    }
    setNowSec(Math.floor(Date.now() / 1000));
  }, [market.id]);

  useEffect(() => {
    const t = setInterval(() => void refreshChain(), STATE_REFRESH_MS);
    return () => clearInterval(t);
  }, [refreshChain]);

  // Saldo + eigene Positionen: ein Open verschmilzt mit der Position derselben Seite — die
  // Vorschau muss deshalb die Summe prüfen (Max 2.500 $ je Position, Margin auf alles).
  const loadBalance = useCallback(async () => {
    if (!viewerAddress) return;
    try {
      const headers = await apiHeaders();
      const [bal, pos] = await Promise.all([fetch('/api/account/balances', { headers }), fetch('/api/perp/positions', { headers })]);
      if (bal.ok) {
        const json = (await bal.json()) as { wallets: { address: string; usdc: number | null }[] };
        setUsdcBalance(json.wallets.find((w) => w.address === viewerAddress)?.usdc ?? null);
      }
      if (pos.ok) {
        const json = (await pos.json()) as { positions: PositionState[] };
        setPositions(json.positions.filter((p) => p.owner === viewerAddress && p.market === market.address));
      }
    } catch {
      /* Saldo/Positionen sind Komfort — das Programm entscheidet zuletzt */
    }
  }, [viewerAddress, market.address]);
  useEffect(() => {
    void loadBalance();
  }, [loadBalance]);

  const m = chain.market;
  const params = useMemo(() => (m ? marketParams(m) : null), [m]);
  // Live-Nachricht gewinnt (Sekunden-Takt), sonst der letzte On-Chain-Stand — nie 0 erfinden.
  const indexPrice: bigint | null = live ? toE6(live.index) : m && BigInt(m.indexPrice) > 0n ? BigInt(m.indexPrice) : null;
  const indexAt: string | null = live ? live.ts : m && m.indexTs > 0 ? new Date(m.indexTs * 1000).toISOString() : null;
  const session = live ? sessionFromMessage(live, market.maxLeverageOpenX10) : (m?.session ?? SESSION.CLOSED);
  const tradable = session === SESSION.RTH || session === SESSION.OFF_HOURS;
  const active = m?.status === MARKET_STATUS.ACTIVE;
  const collateralUsd = parseE6(stake);
  const options = params ? leverageOptions(session, params, nowSec) : [];
  const earnings = params ? overrideActive(session, params, nowSec) : false;

  // M2 (A.2): Vorzeichen-Logik — Wrapper unter fair ⇒ Konvergenz = Long Abweichung; vorbelegt, bis der Nutzer wählt.
  const bp = isM2 && indexPrice != null ? deviationBp(indexPrice) : null;
  const convSide = bp != null ? convergenceSide(bp) : null;
  useEffect(() => {
    if (convSide != null && !sideTouched) setSide(convSide);
  }, [convSide, sideTouched]);

  // Caps (OI, Skew, Auslastung) VOR dem Klick — mit Markt-Aggregaten und Vault-Stand wie das Programm.
  const caps = useMemo(() => (m && chain.vault ? capsLike(m, chain.vault) : null), [m, chain.vault]);
  const existingState = positions.find((p) => p.side === side) ?? null;
  const existing = useMemo(() => (existingState ? positionLike(existingState) : null), [existingState]);
  const preview = useMemo(
    () => (params ? tradePreview({ side, collateralUsd, leverageX10, indexPrice, session, params, nowSec, caps, existing }) : null),
    [params, side, collateralUsd, leverageX10, indexPrice, session, nowSec, caps, existing],
  );
  const example = isM2 && preview ? convergenceExample(side, preview) : null;

  const utilization = chain.vault ? utilizationBps(vaultLike(chain.vault)) : null;
  const borrowBpsHr = params && utilization != null ? borrowRateBpsPerHour(params.borrowRateHrCbps, utilization) : null;
  const oiUsd = m ? BigInt(m.longCostUsd) + BigInt(m.shortCostUsd) : null;
  // Angezeigt wird der WIRKSAME Cap: im Vorsichtsmodus (Insurance < 1 % TVL) halbiert, wie im Programm.
  const caution = caps ? cautionMode(caps) : false;
  const oiCapUsd = m && chain.vault ? (BigInt(chain.vault.ownedLiquidityUsd) * BigInt(m.params.maxOiShareBps)) / 10_000n / (caution ? 2n : 1n) : null;

  const busy = phase.step === 'building' || phase.step === 'signing' || phase.step === 'sending';
  const canSubmit = Boolean(viewerAddress && params && preview && !preview.reason && preview.quote && tradable && active && !busy && preIpoAck);

  const submit = async () => {
    if (!viewerAddress) {
      const result = await privyService.signIn().catch(() => 'cancelled' as const);
      if (result === 'signed-in') window.location.reload();
      return;
    }
    if (!preview?.quote || !collateralUsd) return;
    try {
      const signature = await runPerpTx(
        {
          kind: 'open',
          address: viewerAddress,
          marketId: market.id,
          side: side as 1 | 2,
          sizeUnits: preview.sizeUnits.toString(),
          collateralUsd: collateralUsd.toString(),
          priceLimit: preview.priceLimit.toString(),
        },
        (step) => setPhase({ step }),
      );
      setPhase({ step: 'done', signature });
      void refreshChain();
      void loadBalance();
    } catch (err) {
      setPhase({ step: 'error', message: err instanceof Error ? err.message : 'Order failed' });
    }
  };

  const stateText = !m
    ? 'On-chain state unavailable — cannot trade right now.'
    : !active
      ? m.status === MARKET_STATUS.SETTLEMENT
        ? 'Market in settlement — positions are paid out at the settlement price, no trading.'
        : 'Market paused — the drift breaker tripped (reopens automatically once the index has been stable for 15 minutes) or the operator paused it.'
      : isM2 && session === SESSION.RTH
        ? 'Open 24/7 · leverage capped at 2×'
        : (SESSION_TEXT[session] ?? '');

  const sideWord = SIDE_LABEL[side]?.toLowerCase() ?? '';
  const cta = !viewerAddress
    ? 'Sign in to trade'
    : busy
      ? phase.step === 'building'
        ? 'Building …'
        : phase.step === 'signing'
          ? 'Waiting for signature …'
          : 'Sending …'
      : isM2
        ? `Open ${sideWord} deviation — ${collateralUsd ? fmtE6(collateralUsd) : '0'} USDC`
        : `Open ${sideWord} ${leverageX10 / 10}× — ${collateralUsd ? fmtE6(collateralUsd) : '0'} USDC`;

  const methodologyHref = `/methodology/${market.symbol}`;
  // M2 zeigt Entry/Liquidation als Abweichung in bp — nie in $ (Verwechslungsschutz, Leitprinzip 5).
  const fmtPx = (v: bigint, digits = 2) => (isM2 ? fmtBps(deviationBp(v)) : `$${fmtE6(v, digits)}`);

  return (
    <div className="panel" style={{ padding: '14px 16px', fontSize: 13, maxWidth: variant === 'inline' ? 420 : undefined }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span className="label">{isM2 ? `Convergence · ${market.tokenSymbol ?? market.symbol}` : `Perp · ${market.ticker}-USD`}</span>
        <span className="faint" style={{ fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span className="live-dot" data-stale={String(!connected || indexAt == null)} aria-hidden />
          {indexAt ? fmtAge(indexAt) : 'no index'}
        </span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, alignItems: 'baseline' }}>
        <span className={`mono${bp != null ? ` ${bpsClass(bp)}` : ''}`} style={{ fontSize: 20, fontWeight: 500 }}>
          {isM2 ? (bp != null ? fmtBps(bp) : '—') : indexPrice != null ? `$${fmtE6(indexPrice)}` : '—'}
        </span>
        <span className="faint" style={{ fontSize: 12 }}>
          Borrow <span className="mono">{borrowBpsHr == null ? '—' : `${fmtBps(borrowBpsHr)}/h`}</span>
        </span>
      </div>
      <div className="faint" style={{ fontSize: 11.5, marginTop: 2 }}>
        OI <span className="mono">{oiUsd != null ? fmtE6(oiUsd, 0) : '—'}</span>
        {oiCapUsd != null && (
          <>
            {' / '}
            <span className="mono">{fmtE6(oiCapUsd, 0)}</span> ${caution ? ' (caution mode: caps halved)' : ''}
          </>
        )}
        {' · Vault utilization '}
        <span className="mono">{utilization == null ? '—' : `${(utilization / 100).toFixed(0)} %`}</span>
      </div>
      {utilization != null && (
        <div style={{ height: 1, background: 'var(--line)', marginTop: 6 }} aria-hidden>
          <div style={{ height: 1, width: `${Math.min(100, utilization / 100)}%`, background: 'var(--violet)' }} />
        </div>
      )}
      {isM2 && (
        <p className="faint" style={{ fontSize: 11.5, margin: '8px 0 0', lineHeight: 1.45 }}>
          You trade the <strong>deviation</strong> of {market.tokenSymbol ?? 'the wrapper'} from fair value — not the stock price.
          {bp != null ? ` Currently ${fmtBps(bp)}.` : ''} Index: impact-weighted from our $10k quotes (not mid).{' '}
          <Link href={methodologyHref} style={{ color: 'var(--violet-bright)' }}>
            How is the index computed?
          </Link>
        </p>
      )}
      {market.marketType === 'pre_ipo' && (
        <p className="faint" style={{ fontSize: 11.5, margin: '8px 0 0', lineHeight: 1.45 }}>
          Index = liquidity-weighted composite of the pre-IPO wrappers — no exchange price exists.{' '}
          <Link href={methodologyHref} style={{ color: 'var(--violet-bright)' }}>
            How is this index computed?
          </Link>
        </p>
      )}
      {earnings && params && (
        <p className="muted" style={{ fontSize: 12, margin: '8px 0 0' }}>
          <span className="badge">Earnings window</span> opening capped at {Math.floor(100_000 / params.overrideInitialMarginBps) / 10}× until {fmtTime(params.overrideUntilTs)} — existing positions untouched.
        </p>
      )}

      <div className="hairline-t" style={{ marginTop: 12, paddingTop: 12 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[SIDE.LONG, SIDE.SHORT].map((s) => {
            const label = isM2 ? (convSide == null ? SIDE_LABEL[s] : s === convSide ? 'On convergence (→0)' : 'On widening') : SIDE_LABEL[s];
            return (
              <button
                key={s}
                type="button"
                className="chip"
                data-active={String(side === s)}
                onClick={() => {
                  setSide(s);
                  setSideTouched(true);
                }}
                style={side === s ? { color: s === SIDE.LONG ? 'var(--pos)' : 'var(--neg)', borderColor: s === SIDE.LONG ? 'var(--pos)' : 'var(--neg)' } : undefined}
                title={isM2 ? `${SIDE_LABEL[s]} deviation` : undefined}
              >
                {label}
              </button>
            );
          })}
        </div>
        {isM2 && (
          <p className="faint" style={{ fontSize: 11, margin: '4px 0 0' }}>
            = {sideWord} deviation in the market
          </p>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
          <span className="label" style={{ flex: '0 0 52px' }}>
            Stake
          </span>
          <input
            className="input mono"
            inputMode="decimal"
            value={stake}
            onChange={(e) => setStake(e.target.value)}
            aria-label="Stake in USDC"
            style={{ flex: 1 }}
          />
          <span className="faint" style={{ fontSize: 12 }}>
            USDC
          </span>
        </div>
        {viewerAddress && isDevnet && usdcBalance != null && usdcBalance <= 0 && (
          <p className="faint" style={{ fontSize: 11.5, margin: '6px 0 0 62px' }}>
            No test USDC —{' '}
            <Link href="/account" style={{ color: 'var(--violet-bright)' }}>
              get some from the faucet
            </Link>
          </p>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
          <span className="label" style={{ flex: '0 0 52px' }}>
            Leverage
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {options.map((o) => (
              <button
                key={o.x10}
                type="button"
                className="chip"
                data-active={String(leverageX10 === o.x10)}
                disabled={o.disabled}
                title={o.disabled ? (earnings ? 'Capped during the earnings window' : 'Not available in this session') : undefined}
                onClick={() => setLeverageX10(o.x10)}
                style={o.disabled ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="hairline-t" style={{ marginTop: 12, paddingTop: 10 }}>
        {isM2 && (
          <Row
            label={bp != null ? `If ${fmtBps(bp)} → 0 bp` : 'If deviation → 0 bp'}
            value={example ? `≈ ${example.pct >= 0 ? '+' : ''}${example.pct.toFixed(1)} % (${leverageX10 / 10}×)  ${example.pnlUsd >= 0n ? '+' : ''}$${fmtE6(example.pnlUsd)}` : '—'}
            strong
            tone={example ? (example.pnlUsd >= 0n ? 'pos' : 'neg') : undefined}
          />
        )}
        <Row label="Position size" value={preview?.quote ? `$${fmtE6(preview.quote.costDelta)}` : '—'} />
        {existing && (
          <Row
            label={`Existing ${sideWord}${isM2 ? ' deviation' : ''} · merges into one position`}
            value={`$${fmtE6(existing.costUsd)} → ${preview?.merged ? `$${fmtE6(preview.merged.costUsd)}` : '—'} (max $${fmtE6(BigInt(m?.params.maxPositionUsd ?? '0'), 0)})`}
            tone={preview?.reason === 'position_too_large' ? 'neg' : 'faint'}
          />
        )}
        <Row label={isM2 ? 'Entry (deviation + impact)' : 'Entry (index + impact)'} value={preview?.quote ? fmtPx(preview.quote.execPrice, 3) : '—'} />
        <Row
          label="Liquidation"
          value={
            preview?.liquidationPrice != null
              ? isM2
                ? fmtPx(preview.liquidationPrice)
                : `$${fmtE6(preview.liquidationPrice)}  ${preview.liquidationDistancePct != null ? `${preview.liquidationDistancePct.toFixed(1)} %` : ''}`
              : '—'
          }
          strong
          tone={preview?.liquidationDistancePct != null && Math.abs(preview.liquidationDistancePct) < 5 ? 'neg' : undefined}
        />
        <Row label="Opening fee" value={preview?.quote ? `$${fmtE6(preview.quote.openFee, 4)}` : '—'} />
        <Row label="Max loss" value={collateralUsd ? `$${fmtE6(collateralUsd)} (stake)` : '—'} />
      </div>

      <div className="hairline-t" style={{ marginTop: 10, paddingTop: 10 }}>
        <p className={`${tradable && active ? 'muted' : 'neg'}`} style={{ margin: 0, fontSize: 12 }}>
          {stateText}
        </p>
        {preview?.reason && viewerAddress && (
          <p className="faint" style={{ margin: '4px 0 0', fontSize: 12 }}>
            {REASON_TEXT[preview.reason]}
          </p>
        )}
        {market.marketType === 'pre_ipo' && !preIpoAck && (
          <div className="panel" style={{ borderColor: 'var(--illiquid)', padding: '10px 12px', marginTop: 10, fontSize: 12 }}>
            <p style={{ margin: '0 0 6px' }}>The wrappers behind this index carry different legal claims (broker custody vs. SPV).</p>
            <p style={{ margin: '0 0 6px' }}>The index can jump on wrapper events (freezes, disputes) — there is no exchange price as an anchor.</p>
            <p style={{ margin: '0 0 8px' }}>Therefore: max 2×, wide liquidation bands.</p>
            <button type="button" className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }} onClick={ackPreIpo}>
              Understood
            </button>
          </div>
        )}
        <button
          type="button"
          className="btn"
          style={{ width: '100%', marginTop: 10 }}
          disabled={viewerAddress ? !canSubmit : busy}
          onClick={() => void submit()}
        >
          {cta}
        </button>
        {phase.step === 'done' && (
          <p className="mono" style={{ margin: '8px 0 0', fontSize: 12 }}>
            Position open ·{' '}
            <a href={solscanTx(phase.signature)} target="_blank" rel="noreferrer" style={{ color: 'var(--violet)' }}>
              {phase.signature.slice(0, 8)}… ↗
            </a>
            {' · '}
            <Link href="/positions" style={{ color: 'var(--violet-bright)' }}>
              → Positions
            </Link>
          </p>
        )}
        {phase.step === 'error' && (
          <p className="neg" style={{ margin: '8px 0 0', fontSize: 12 }}>
            {phase.message}
          </p>
        )}
        <p className="faint" style={{ margin: '8px 0 0', fontSize: 11 }}>
          Index {live ? `${isM2 ? `${fmtBps(deviationBp(toE6(live.index)))} (offset ${e6ToNumber(toE6(live.index)).toFixed(2)})` : e6ToNumber(toE6(live.index)).toFixed(2)} live via ws` : 'from chain'} ·{' '}
          <Link href={methodologyHref} style={{ color: 'var(--violet-bright)' }}>
            how it is computed
          </Link>
        </p>
      </div>
    </div>
  );
}
