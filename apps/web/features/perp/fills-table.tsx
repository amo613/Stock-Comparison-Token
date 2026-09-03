// Positions-Historie (PERP-CONCEPT A.4): geschlossene Positionen, Liquidationen und
// Settlements aus perp_fill, mit Tx-Link. Liquidierte Zeilen tragen ein Badge —
// Ehrlichkeit gilt auch gegen den Nutzer. RSC, keine Interaktion.
import type { PerpFillRow } from '@ssc/shared/db/queries/perp';
import { SIDE } from '@ssc/shared/perp/constants';
import { solscanTx } from '../../lib/cluster.ts';
import { bpsClass, fmtBps, fmtDate, fmtNum, fmtUsd } from '../../lib/fmt.ts';

const KIND_LABEL: Record<PerpFillRow['kind'], string> = { open: 'Open', close: 'Close', liquidate: 'Liquidated', settle: 'Settled' };
const TYPE_LABEL: Record<PerpFillRow['marketType'], string> = { index: 'M1', convergence: 'M2', pre_ipo: 'M3' };

/** M2-Zeilen zeigen den Preis als Abweichung in bp, nie in $ (Verwechslungsschutz). */
const price = (f: PerpFillRow) => {
  if (f.marketType !== 'convergence') return fmtUsd(f.price);
  const bp = Number(f.price) - 10_000;
  return <span className={bpsClass(bp)}>{fmtBps(bp)}</span>;
};

const signed = (v: string | null) => {
  if (v == null) return <span className="faint">—</span>;
  const n = Number(v);
  return <span className={n >= 0 ? 'pos' : 'neg'}>{`${n >= 0 ? '+' : ''}${fmtUsd(n)}`}</span>;
};

export function FillsTable({ rows }: { rows: PerpFillRow[] }) {
  return (
    <section style={{ marginTop: 28 }}>
      <h2 style={{ margin: 0 }}>
        History{' '}
        <span className="faint" style={{ fontWeight: 400 }}>
          · last {rows.length} fills
        </span>
      </h2>
      {rows.length === 0 ? (
        <p className="muted" style={{ marginTop: 8 }}>
          No fills recorded yet — opens, closes, liquidations and settlements appear here once confirmed.
        </p>
      ) : (
        <div className="panel" style={{ marginTop: 12, overflowX: 'auto' }}>
          <table className="data">
            <thead>
              <tr>
                <th>Time</th>
                <th>Market</th>
                <th>Event</th>
                <th>Side</th>
                <th className="num">Size</th>
                <th className="num">Price</th>
                <th className="num">Fee</th>
                <th className="num">PnL</th>
                <th className="num">Payout</th>
                <th>Tx</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr key={`${f.signature}-${f.eventIndex}`}>
                  <td className="faint" style={{ whiteSpace: 'nowrap' }}>
                    {fmtDate(f.ts)} {f.ts.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}
                  </td>
                  <td>
                    <span className="mono">{f.ticker}-USD</span>
                    <span className="faint" style={{ marginLeft: 6, fontSize: 11 }}>
                      {TYPE_LABEL[f.marketType]}
                    </span>
                  </td>
                  <td>{f.kind === 'liquidate' ? <span className="badge neg">liquidated</span> : KIND_LABEL[f.kind]}</td>
                  <td className={f.side === SIDE.LONG ? 'pos' : 'neg'}>{f.side === SIDE.LONG ? 'Long' : 'Short'}</td>
                  <td className="num">{fmtNum(f.sizeUnits)}</td>
                  <td className="num">{price(f)}</td>
                  <td className="num">{fmtUsd(f.feeUsd)}</td>
                  <td className="num">{signed(f.pnlUsd)}</td>
                  <td className="num">{f.payoutUsd == null ? <span className="faint">—</span> : fmtUsd(f.payoutUsd)}</td>
                  <td>
                    <a href={solscanTx(f.signature)} target="_blank" rel="noreferrer" className="mono" style={{ color: 'var(--violet)', fontSize: 12 }}>
                      {f.signature.slice(0, 6)}… ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
