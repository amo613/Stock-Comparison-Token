// LP-Vault (PERP-CONCEPT A.5): die Gegenseite aller Märkte — NAV, Anteilspreis,
// Auslastung, 7d-APR aus Fees, NAV-Chart aus Snapshots, eigene Einlage/Wert/abholbare
// Fees, Ein- und Auszahlung, Fee-Herkunft je Markt.
import type { Metadata } from 'next';
import { PublicKey } from '@solana/web3.js';
import { listVaultSnapshots, perpFeesByMarketSince, type PerpFillKind } from '@ssc/shared/db/queries/perp';
import { primaryViewerWallet } from '../../features/account/wallets.ts';
import { readLpPosition, readVault } from '../../features/perp/chain.ts';
import { VaultChart } from '../../features/perp/vault-chart.tsx';
import { VaultPanel } from '../../features/perp/vault-panel.tsx';
import { APR_WINDOW_DAYS, lpApr, navSeries, sharePriceSeries } from '../../features/perp/vault-stats.ts';
import { getDb } from '../../lib/db.ts';
import { fmtNum, fmtUsd } from '../../lib/fmt.ts';
import { sessionViewer } from '../../lib/session.ts';

export const metadata: Metadata = { title: 'Vault', description: 'The LP vault — counterparty of every trader. Deposit, withdraw, claim fees.' };
export const dynamic = 'force-dynamic';

const DAY_MS = 86_400_000;
const CHART_DAYS = 30;
const KIND_LABEL: Record<PerpFillKind, string> = { open: 'opening fees', close: 'closing fees', liquidate: 'liquidation penalties', settle: 'settlements' };

export default async function VaultPage() {
  const now = Date.now();
  const db = getDb();
  const viewer = await sessionViewer();
  const primary = viewer ? primaryViewerWallet(viewer.wallets) : null;
  const [vault, lp, snapshots, fees] = await Promise.all([
    readVault().catch(() => null),
    primary ? readLpPosition(new PublicKey(primary.address)).catch(() => null) : Promise.resolve(null),
    listVaultSnapshots(db, new Date(now - CHART_DAYS * DAY_MS)).catch(() => []),
    perpFeesByMarketSince(db, new Date(now - APR_WINDOW_DAYS * DAY_MS)).catch(() => []),
  ]);
  const apr = lpApr(snapshots, now);
  const windowPoints = snapshots.filter((p) => p.ts.getTime() >= now - APR_WINDOW_DAYS * DAY_MS);
  const borrow7d = windowPoints.length > 1 ? windowPoints[windowPoints.length - 1]!.cumBorrowFeesUsd - windowPoints[0]!.cumBorrowFeesUsd : null;
  const feeTotal = fees.reduce((s, f) => s + f.feeUsd, 0);

  return (
    <main>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
          <h1>Vault</h1>
          <span className="muted">the counterparty</span>
        </div>
        <span className="badge">Devnet · all balances are play money</span>
      </div>
      <VaultPanel
        initialVault={vault}
        initialLp={lp}
        viewerAddress={primary?.address ?? null}
        apr={apr ? { pct: apr.aprPct, spanDays: apr.spanDays } : null}
        chart={<VaultChart nav={navSeries(snapshots)} sharePrice={sharePriceSeries(snapshots)} />}
        feeOrigin={
          <section className="panel" style={{ marginTop: 16, overflowX: 'auto' }}>
            <div className="hairline-b" style={{ padding: '12px 18px' }}>
              <span className="label">Where the fees come from · last {APR_WINDOW_DAYS} days</span>
            </div>
            {fees.length === 0 && borrow7d == null ? (
              <p className="faint" style={{ margin: 0, padding: '12px 18px', fontSize: 12 }}>
                No fills in the window yet.
              </p>
            ) : (
              <table className="data">
                <thead>
                  <tr>
                    <th>Market</th>
                    <th>Source</th>
                    <th className="num">Fills</th>
                    <th className="num">Fees</th>
                  </tr>
                </thead>
                <tbody>
                  {fees.map((f) => (
                    <tr key={`${f.marketId}-${f.kind}`}>
                      <td className="mono">{f.symbol}</td>
                      <td className="muted">{KIND_LABEL[f.kind]}</td>
                      <td className="num">{fmtNum(f.fills)}</td>
                      <td className="num">{fmtUsd(f.feeUsd)}</td>
                    </tr>
                  ))}
                  {borrow7d != null && (
                    <tr>
                      <td className="mono">all</td>
                      <td className="muted">borrow fees (paid by open positions, 100 % to the vault)</td>
                      <td className="num faint">—</td>
                      <td className="num">{fmtUsd(borrow7d)}</td>
                    </tr>
                  )}
                  <tr>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      total
                    </td>
                    <td className="faint">of which 50 % of trading fees go to the LP fee pool, 30 % insurance, 20 % treasury; penalties 30 % keeper / 70 % insurance</td>
                    <td className="num faint">—</td>
                    <td className="num" style={{ fontWeight: 600 }}>
                      {fmtUsd(feeTotal + (borrow7d ?? 0))}
                    </td>
                  </tr>
                </tbody>
              </table>
            )}
          </section>
        }
      />
    </main>
  );
}
