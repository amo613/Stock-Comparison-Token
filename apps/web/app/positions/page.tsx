// Positionen (PERP-CONCEPT A.4): Chain ist die Wahrheit — offene Positionen aller
// Solana-Wallets des angemeldeten Nutzers, Live-PnL im Client aus dem perp:-Kanal.
import type { Metadata } from 'next';
import { PublicKey } from '@solana/web3.js';
import { listAllPerpMarkets, listPerpFillsForOwners } from '@ssc/shared/db/queries/perp';
import { marketPda } from '@ssc/shared/perp/program';
import { SignInButton } from '../../features/account/sign-in-button.tsx';
import { primaryViewerWallet, shortAddress } from '../../features/account/wallets.ts';
import { readMarkets, readPositions } from '../../features/perp/chain.ts';
import { FillsTable } from '../../features/perp/fills-table.tsx';
import { PositionsTable, type PositionRow } from '../../features/perp/positions-table.tsx';
import { getDb } from '../../lib/db.ts';
import { sessionViewer } from '../../lib/session.ts';

export const metadata: Metadata = { title: 'Positions', description: 'Your open perp positions — live PnL, close, add collateral.' };
export const dynamic = 'force-dynamic';

export default async function PositionsPage() {
  const viewer = await sessionViewer();
  if (!viewer) {
    return (
      <main style={{ maxWidth: 820 }}>
        <h1>Positions</h1>
        <div className="panel" style={{ marginTop: 24, padding: '18px 20px', display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="muted">Sign in to see your positions.</span>
          <SignInButton />
        </div>
      </main>
    );
  }

  const wallets = viewer.wallets.filter((w) => w.chainType === 'solana');
  const primary = primaryViewerWallet(viewer.wallets);
  const db = getDb();
  // ALLE Märkte, auch pausierte/im Settlement — eine Position darf nie aus der Liste fallen (E2, §6.4).
  const [dbMarkets, positionsPerWallet, fills] = await Promise.all([
    listAllPerpMarkets(db),
    Promise.all(wallets.map((w) => readPositions(new PublicKey(w.address)).catch(() => []))),
    listPerpFillsForOwners(
      db,
      wallets.map((w) => w.address),
    ),
  ]);
  const positions = positionsPerWallet.flat();
  const byPda = new Map(dbMarkets.map((m) => [marketPda(m.id).toBase58(), m] as const));
  const marketIds = [...new Set(positions.flatMap((p) => (byPda.get(p.market) ? [byPda.get(p.market)!.id] : [])))];
  const chainMarkets = await readMarkets(marketIds).catch(() => new Map());

  const rows: PositionRow[] = positions.flatMap((position) => {
    const m = byPda.get(position.market);
    const state = m ? chainMarkets.get(m.id) : undefined;
    return m && state
      ? [{ position, market: state, symbol: m.symbol, ticker: m.ticker, marketType: m.marketType, maxLeverageOpenX10: m.maxLeverageOpenX10 }]
      : [];
  });

  return (
    <main>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <h1>Positions</h1>
        <span className="badge">
          Devnet · {primary ? shortAddress(primary.address) : 'no wallet'}
          {wallets.length > 1 ? ` +${wallets.length - 1}` : ''}
        </span>
      </div>
      {primary ? (
        <PositionsTable rows={rows} viewerAddress={primary.address} />
      ) : (
        <p className="muted" style={{ marginTop: 16 }}>
          No Solana wallet on this account.
        </p>
      )}
      <FillsTable rows={fills} />
    </main>
  );
}
