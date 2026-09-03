'use client';
// Positionen (PERP-CONCEPT A.4): table.data mit Live-PnL aus dem perp:-Kanal —
// dieselben Formeln wie das Programm (shared/perp/math). Schließen und
// Nachschuss laufen über den einen Signier-Flow (execute.ts), inline, kein Modal.
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { closeQuote, equity, liquidationPrice, pnl } from '@ssc/shared/perp/math';
import { BPS, deviationBp, SESSION, SIDE, toE6 } from '@ssc/shared/perp/constants';
import { sessionFromMessage } from '@ssc/shared/perp/session';
import { marketParams, positionLike, type MarketState, type PositionState } from '@ssc/shared/perp/state';
import { solscanTx } from '../../lib/cluster.ts';
import { fmtAge, fmtBps } from '../../lib/fmt.ts';
import { usePerpIndex } from '../../lib/use-perp-index.ts';
import { fmtE6, parseE6, pctDistance } from './amounts.ts';
import { runPerpTx, type ExecuteStep } from './execute.ts';
import { SLIPPAGE_BPS, SIDE_LABEL } from './trade-calc.ts';

export interface PositionRow {
  position: PositionState;
  market: MarketState;
  /** DB-Stammdaten des Markts */
  symbol: string;
  ticker: string;
  marketType: 'index' | 'convergence' | 'pre_ipo';
  maxLeverageOpenX10: number;
}

type RowPhase = { step: 'idle' } | { step: ExecuteStep; action: 'close' | 'add' } | { step: 'done'; signature: string } | { step: 'error'; message: string };

const TYPE_LABEL: Record<PositionRow['marketType'], string> = { index: 'M1', convergence: 'M2', pre_ipo: 'M3' };

/** M2-Zeilen zeigen Entry/Index/Liq in bp — nie in $ (PERP-CONCEPT A.4, Verwechslungsschutz). */
const fmtPx = (v: bigint, m2: boolean, digits = 2) => (m2 ? fmtBps(deviationBp(v)) : `$${fmtE6(v, digits)}`);

export function PositionsTable({ rows: initialRows, viewerAddress }: { rows: PositionRow[]; viewerAddress: string }) {
  const [rows, setRows] = useState(initialRows);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [topUp, setTopUp] = useState('50');
  const [phase, setPhase] = useState<Record<string, RowPhase>>({});
  const { indices } = usePerpIndex(rows.map((r) => r.symbol));

  const computed = useMemo(
    () =>
      rows.map((r) => {
        const live = indices.get(r.symbol) ?? null;
        const price: bigint | null = live ? toE6(live.index) : BigInt(r.market.indexPrice) > 0n ? BigInt(r.market.indexPrice) : null;
        const p = positionLike(r.position);
        const params = marketParams(r.market);
        const session = live ? sessionFromMessage(live, r.maxLeverageOpenX10) : r.market.session;
        const upnl = price != null ? pnl(p.side, p.sizeUnits, p.costUsd, price) : null;
        const eq = upnl != null ? equity(p.collateralUsd, upnl) : null;
        const liq = liquidationPrice(p.side, p.sizeUnits, p.costUsd, p.collateralUsd, params.maintenanceMarginBps);
        const entry = p.sizeUnits > 0n ? (p.costUsd * 1_000_000n) / p.sizeUnits : 0n;
        const leverageX10 = p.collateralUsd > 0n ? Number((p.costUsd * 10n) / p.collateralUsd) : 0;
        const quote = price != null ? closeQuote(p, 0n, price, params) : null;
        return { r, live, price, p, params, session, upnl, eq, liq, entry, leverageX10, quote, at: live ? live.ts : r.market.indexTs > 0 ? new Date(r.market.indexTs * 1000).toISOString() : null };
      }),
    [rows, indices],
  );

  // Fehlt ein Index, ist die Summe unbekannt — nie eine fehlende Zahl als 0 mitzählen.
  const totals = computed.reduce<{ collateral: bigint; pnl: bigint | null }>(
    (acc, c) => ({ collateral: acc.collateral + c.p.collateralUsd, pnl: acc.pnl == null || c.upnl == null ? null : acc.pnl + c.upnl }),
    { collateral: 0n, pnl: 0n },
  );
  const [closed, setClosed] = useState<{ label: string; signature: string } | null>(null);

  const act = async (c: (typeof computed)[number], action: 'close' | 'add') => {
    const key = c.r.position.address;
    try {
      let signature: string;
      if (action === 'close') {
        if (!c.quote) throw new Error('No index price — cannot quote the close.');
        const long = c.p.side === SIDE.LONG;
        const limit = long
          ? (c.quote.execPrice * (BPS - BigInt(SLIPPAGE_BPS))) / BPS
          : (c.quote.execPrice * (BPS + BigInt(SLIPPAGE_BPS))) / BPS;
        signature = await runPerpTx(
          { kind: 'close', address: viewerAddress, marketId: c.r.market.marketId, side: c.p.side as 1 | 2, sizeToClose: '0', priceLimit: limit.toString() },
          (step) => setPhase((s) => ({ ...s, [key]: { step, action } })),
        );
        // Bestätigung ZUERST sichtbar machen (die Zeile verschwindet gleich), dann die Zeile entfernen.
        setClosed({ label: `${c.r.ticker}-USD ${SIDE_LABEL[c.p.side]?.toLowerCase() ?? ''}`, signature });
        setExpanded(null);
        setRows((prev) => prev.filter((x) => x.position.address !== key));
      } else {
        const amount = parseE6(topUp);
        if (!amount || amount <= 0n) throw new Error('Enter an amount in USDC.');
        signature = await runPerpTx(
          { kind: 'add_collateral', address: viewerAddress, marketId: c.r.market.marketId, side: c.p.side as 1 | 2, amountUsd: amount.toString() },
          (step) => setPhase((s) => ({ ...s, [key]: { step, action } })),
        );
        setRows((prev) =>
          prev.map((x) =>
            x.position.address === key
              ? { ...x, position: { ...x.position, collateralUsd: (BigInt(x.position.collateralUsd) + amount).toString() } }
              : x,
          ),
        );
      }
      setPhase((s) => ({ ...s, [key]: { step: 'done', signature } }));
    } catch (err) {
      setPhase((s) => ({ ...s, [key]: { step: 'error', message: err instanceof Error ? err.message : 'Failed' } }));
    }
  };

  const closedNotice = closed && (
    <p className="mono" style={{ margin: '12px 0 0', fontSize: 12 }}>
      Closed {closed.label} ·{' '}
      <a href={solscanTx(closed.signature)} target="_blank" rel="noreferrer" style={{ color: 'var(--violet)' }}>
        {closed.signature.slice(0, 8)}… ↗
      </a>
      {' · '}
      <span className="faint">the fill appears in the history below on the next load</span>
    </p>
  );

  if (rows.length === 0) {
    return (
      <>
        {closedNotice}
        <p className="muted" style={{ marginTop: 16 }}>
          No open positions. Pick a market on an asset page, e.g.{' '}
          <Link href="/asset/TSLA" style={{ color: 'var(--violet-bright)' }}>
            TSLA
          </Link>
          .
        </p>
      </>
    );
  }

  return (
    <>
      {closedNotice}
      <div className="statstrip" style={{ marginTop: 16 }}>
        <div>
          <div className="label">Open</div>
          <div className="value">{rows.length}</div>
        </div>
        <div>
          <div className="label">Margin bound</div>
          <div className="value">${fmtE6(totals.collateral)}</div>
        </div>
        <div>
          <div className="label">PnL (live)</div>
          <div className={`value ${totals.pnl == null ? 'faint' : totals.pnl >= 0n ? 'pos' : 'neg'}`}>
            {totals.pnl == null ? '—' : `${totals.pnl >= 0n ? '+' : ''}$${fmtE6(totals.pnl)}`}
          </div>
          {totals.pnl == null && <div className="faint" style={{ fontSize: 10.5 }}>a position has no index yet</div>}
        </div>
      </div>

      <div className="panel" style={{ marginTop: 16, overflowX: 'auto' }}>
        <table className="data">
          <thead>
            <tr>
              <th>Market</th>
              <th>Side</th>
              <th className="num">Size</th>
              <th className="num">Lev.</th>
              <th className="num">Entry</th>
              <th className="num">Index (live)</th>
              <th className="num">Liq.</th>
              <th className="num">PnL (live)</th>
              <th>Age</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {computed.map((c) => {
              const key = c.r.position.address;
              const ph = phase[key] ?? { step: 'idle' };
              const busy = ph.step === 'building' || ph.step === 'signing' || ph.step === 'sending';
              const closing = busy && 'action' in ph && ph.action === 'close';
              const tradable = c.session === SESSION.RTH || c.session === SESSION.OFF_HOURS;
              const m2 = c.r.marketType === 'convergence';
              const dist = c.liq != null && c.price != null ? pctDistance(c.price, c.liq) : null;
              const isOpen = expanded === key;
              return [
                <tr key={key} className="clickable" onClick={() => setExpanded(isOpen ? null : key)}>
                  <td>
                    <span className="mono">{m2 ? c.r.symbol : `${c.r.ticker}-USD`}</span>
                    <span className="faint" style={{ marginLeft: 6, fontSize: 11 }}>
                      {TYPE_LABEL[c.r.marketType]}
                    </span>
                  </td>
                  <td className={c.p.side === SIDE.LONG ? 'pos' : 'neg'}>{m2 ? `${SIDE_LABEL[c.p.side]} dev.` : SIDE_LABEL[c.p.side]}</td>
                  <td className="num">${fmtE6(c.p.costUsd)}</td>
                  <td className="num">{(c.leverageX10 / 10).toFixed(1)}×</td>
                  <td className="num">{fmtPx(c.entry, m2, 3)}</td>
                  <td className="num">
                    {c.price != null ? fmtPx(c.price, m2) : '—'}
                    <div className="faint" style={{ fontSize: 10.5 }}>{c.at ? fmtAge(c.at) : 'no index'}</div>
                  </td>
                  <td className={`num${dist != null && Math.abs(dist) < 5 ? ' neg' : ''}`}>
                    {c.liq != null ? fmtPx(c.liq, m2) : '—'}
                    {dist != null && <div className="faint" style={{ fontSize: 10.5 }}>{m2 && c.price != null && c.liq != null ? fmtBps(deviationBp(c.liq) - deviationBp(c.price)) : `${dist.toFixed(1)} %`}</div>}
                  </td>
                  <td className={`num ${c.upnl == null ? 'faint' : c.upnl >= 0n ? 'pos' : 'neg'}`}>
                    {c.upnl == null ? '—' : `${c.upnl >= 0n ? '+' : ''}$${fmtE6(c.upnl)}`}
                  </td>
                  <td className="faint">{fmtAge(new Date(c.r.position.openedTs * 1000))}</td>
                  <td>
                    <button type="button" className="btn btn-ghost" style={{ padding: '3px 9px', fontSize: 12 }}>
                      {isOpen ? 'Hide' : 'Manage'}
                    </button>
                  </td>
                </tr>,
                isOpen && (
                  <tr key={`${key}-x`}>
                    <td colSpan={10} style={{ background: 'var(--bg2)' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 28px', alignItems: 'flex-start', fontSize: 12.5 }}>
                        <div style={{ minWidth: 220 }}>
                          <div className="label">Close (full)</div>
                          <div className="mono" style={{ marginTop: 4 }}>
                            {c.quote ? (
                              <>
                                exec {fmtPx(c.quote.execPrice, m2, 3)} · fee ${fmtE6(c.quote.closeFee, 4)} · payout{' '}
                                <span className={c.quote.payout >= c.p.collateralUsd ? 'pos' : 'neg'}>${fmtE6(c.quote.payout)}</span>
                              </>
                            ) : (
                              '—'
                            )}
                          </div>
                          <button
                            type="button"
                            className="btn"
                            style={{ marginTop: 8, padding: '5px 12px', fontSize: 12 }}
                            disabled={busy || !tradable || !c.quote}
                            onClick={() => void act(c, 'close')}
                          >
                            {closing ? 'Working …' : 'Close position'}
                          </button>
                          {!tradable && <div className="neg" style={{ marginTop: 6 }}>Market closed — closing reopens with the session.</div>}
                        </div>
                        <div style={{ minWidth: 220 }}>
                          <div className="label">Add collateral</div>
                          <div style={{ display: 'flex', gap: 8, marginTop: 4, alignItems: 'center' }}>
                            <input className="input mono" inputMode="decimal" value={topUp} onChange={(e) => setTopUp(e.target.value)} style={{ width: 110 }} aria-label="Top-up in USDC" />
                            <span className="faint">USDC</span>
                            <button type="button" className="btn btn-ghost" style={{ padding: '5px 12px', fontSize: 12 }} disabled={busy} onClick={() => void act(c, 'add')}>
                              Add
                            </button>
                          </div>
                          <div className="faint" style={{ marginTop: 6 }}>
                            Equity {c.eq == null ? '—' : `$${fmtE6(c.eq)}`} · collateral ${fmtE6(c.p.collateralUsd)} · always allowed, even when the market is closed.
                          </div>
                        </div>
                        <div style={{ flex: '1 1 240px' }}>
                          {ph.step === 'done' && (
                            <span className="mono">
                              Done ·{' '}
                              <a href={solscanTx(ph.signature)} target="_blank" rel="noreferrer" style={{ color: 'var(--violet)' }}>
                                {ph.signature.slice(0, 8)}… ↗
                              </a>
                            </span>
                          )}
                          {ph.step === 'error' && <span className="neg">{ph.message}</span>}
                        </div>
                      </div>
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
