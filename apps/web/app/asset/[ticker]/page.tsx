// Asset-Seite (plan.md §11, Kernstück): eine Seite pro Underlying, alle
// Wrapper nebeneinander. RSC lädt direkt über @ssc/shared-Queries und
// serialisiert an die Client-Komponenten (ein WebSocket via Provider).
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { getChartSeries } from '@ssc/shared/db/queries/chart';
import { perpMarketsForUnderlying } from '@ssc/shared/db/queries/perp';
import { getMultiplierHistory } from '@ssc/shared/db/queries/tokens';
import {
  accessRoutesForTokens,
  getUnderlyingByTicker,
  tokensForUnderlyings,
} from '@ssc/shared/db/queries/underlyings';
import { scaleSeries } from '@ssc/shared/math/multiplier-history';
import { marketPda } from '@ssc/shared/perp/program';
import type { MarketState, VaultState } from '@ssc/shared/perp/state';
import { primaryViewerWallet } from '../../../features/account/wallets.ts';
import { mapChartPayload } from '../../../features/asset/chart-data.ts';
import { readMarkets, readVault } from '../../../features/perp/chain.ts';
import { TradePanel } from '../../../features/perp/trade-panel.tsx';
import { sessionViewer } from '../../../lib/session.ts';
import { LivePricesProvider } from '../../../features/asset/live-context.tsx';
import { LiveHeader, type LegendToken } from '../../../features/asset/live-header.tsx';
import { PreIpoCompare } from '../../../features/asset/pre-ipo-compare.tsx';
import { fmtMultiplier, type RouteDto, type WrapperDto } from '../../../features/asset/types.ts';
import { UnifiedChart } from '../../../features/asset/unified-chart.tsx';
import { WrapperTable, type ConvergenceDto } from '../../../features/asset/wrapper-table.tsx';
import { CATEGORY_LABEL, fmtDate } from '../../../lib/fmt.ts';
import { getDb } from '../../../lib/db.ts';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ ticker: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { ticker } = await params;
  return { title: `${ticker.toUpperCase()} — wrappers compared` };
}

const iso = (d: Date | null | undefined): string | null => d?.toISOString() ?? null;

export default async function AssetPage({ params, searchParams }: Props) {
  const [{ ticker }, query] = await Promise.all([params, searchParams]);
  // A.2 Deep-Link `?convergence=<symbol>` (Demo-Video): Wrapper-Zeile startet mit offenem Konvergenz-Panel.
  const openConvergence = typeof query.convergence === 'string' ? query.convergence.toUpperCase() : null;
  const db = getDb();
  // Roh wie in den API-Routen — Ticker sind alphanumerisch, upper() macht die DB.
  const underlying = await getUnderlyingByTicker(db, ticker);
  if (!underlying) notFound();

  const rows = await tokensForUnderlyings(db, [underlying.id]);
  const tokenIds = rows.map((r) => r.token.id);
  const now = new Date();
  const [routes, histories, chart, perpMarkets] = await Promise.all([
    accessRoutesForTokens(db, tokenIds),
    Promise.all(rows.map((r) => getMultiplierHistory(db, r.token.id))),
    // Initial: raw, letzte 60 min (Zeitfenster „1h") — Rest lädt der Client nach.
    getChartSeries(db, underlying.id, 'raw', new Date(now.getTime() - 3_600_000), now),
    perpMarketsForUnderlying(db, underlying.id),
  ]);

  // Trade-Panel (PERP-CONCEPT A.1/A.3) rechts mit aktivem M1/M3-Markt; M2 (Konvergenz, A.2)
  // sitzt an der Spread-Zelle des jeweiligen Wrappers. On-Chain-Stand ist Komfort:
  // RPC-Ausfall ⇒ Panel sagt „unavailable", die Seite bleibt.
  const perpMarket = perpMarkets.find((m) => m.marketType === 'index' || m.marketType === 'pre_ipo') ?? null;
  const m2Markets = perpMarkets.filter((m) => m.marketType === 'convergence' && m.token != null);
  let chainMarkets = new Map<number, MarketState>();
  let vaultState: VaultState | null = null;
  let viewerAddress: string | null = null;
  if (perpMarket || m2Markets.length > 0) {
    const ids = [...(perpMarket ? [perpMarket.id] : []), ...m2Markets.map((m) => m.id)];
    const [markets, vault, viewer] = await Promise.all([
      readMarkets(ids).catch(() => new Map<number, MarketState>()),
      readVault().catch(() => null),
      sessionViewer(),
    ]);
    chainMarkets = markets;
    vaultState = vault;
    viewerAddress = viewer ? (primaryViewerWallet(viewer.wallets)?.address ?? null) : null;
  }
  const perpState = perpMarket ? (chainMarkets.get(perpMarket.id) ?? null) : null;
  const convergence: Record<number, ConvergenceDto> = {};
  for (const m of m2Markets) {
    convergence[m.token!.id] = {
      market: { id: m.id, address: marketPda(m.id).toBase58(), symbol: m.symbol, marketType: 'convergence', ticker: underlying.ticker, tokenSymbol: m.token!.symbol, maxLeverageOpenX10: m.maxLeverageOpenX10 },
      state: chainMarkets.get(m.id) ?? null,
      vault: vaultState,
      viewerAddress,
      open: openConvergence === m.symbol.toUpperCase(),
    };
  }

  const routesByToken = new Map<number, RouteDto[]>();
  for (const r of routes) {
    const list = routesByToken.get(r.tokenId) ?? [];
    list.push({
      kind: r.kind,
      isAvailable: r.isAvailable,
      requiresKyc: r.requiresKyc,
      minSizeUsd: r.minSizeUsd,
      notes: r.notes,
    });
    routesByToken.set(r.tokenId, list);
  }

  const wrappers: WrapperDto[] = rows.map((row, i) => ({
    tokenId: row.token.id,
    mint: row.token.mint,
    symbol: row.token.symbol,
    category: row.token.category,
    tradability: row.token.tradability,
    leverageFactor: row.token.leverageFactor,
    leverageDirection: row.token.leverageDirection,
    sharesMultiplier: row.token.sharesMultiplier,
    sharesMultiplierAt: iso(row.token.sharesMultiplierAt),
    issuer: {
      slug: row.issuer.slug,
      name: row.issuer.name,
      instrumentType: row.issuer.instrumentType,
      redeemable: row.issuer.redeemable,
      redeemRequiresKyc: row.issuer.redeemRequiresKyc,
      redeemMinSizeUsd: row.issuer.redeemMinSizeUsd,
      riskNotes: row.issuer.riskNotes,
    },
    routes: routesByToken.get(row.token.id) ?? [],
    history: (histories[i] ?? []).map((h) => ({
      changedAt: h.changedAt.toISOString(),
      multiplier: h.sharesMultiplier,
      source: h.source,
    })),
    latest: row.latest
      ? {
          priceScaled: row.latest.priceScaled,
          refPrice: row.latest.refPrice,
          refIsStale: row.latest.refIsStale,
          spreadVsFairBps: row.latest.spreadVsFairBps,
          execPrice1k: row.latest.execPrice1k,
          execPrice10k: row.latest.execPrice10k,
          execPrice100k: row.latest.execPrice100k,
          liquidityUsd: row.latest.liquidityUsd,
          traders24h: row.latest.traders24h,
          srcUpdatedAt: iso(row.latest.srcUpdatedAt),
        }
      : null,
  }));

  const spot = wrappers.filter((w) => w.category === 'spot');
  const leveraged = wrappers.filter((w) => w.category === 'leveraged');
  const preIpo = wrappers.filter((w) => w.category === 'pre_ipo');
  const chartWrappers = wrappers.filter((w) => w.category !== 'leveraged');

  // Unified Chart NUR ohne Gehebelt (Kategorien nie mischen, plan.md §2).
  const slugByTokenId: Record<number, string> = {};
  for (const w of chartWrappers) slugByTokenId[w.tokenId] = w.issuer.slug;
  const chartDto = mapChartPayload(
    {
      tokens: chart.tokens.map((t) => ({
        tokenId: t.tokenId,
        symbol: t.symbol,
        points: scaleSeries(t.points, t.multiplierHistory, t.currentMultiplier),
      })),
      reference: chart.reference,
    },
    slugByTokenId,
  );

  const legendSource = chartWrappers.length > 0 ? chartWrappers : wrappers;
  const legendTokens: LegendToken[] = legendSource.flatMap((w) =>
    w.symbol
      ? [{ symbol: w.symbol, issuerSlug: w.issuer.slug, priceScaled: w.latest?.priceScaled ?? null }]
      : [],
  );
  const initialStale =
    chartWrappers.find((w) => w.latest?.refIsStale != null)?.latest?.refIsStale ?? false;
  const symbols = wrappers.flatMap((w) => (w.symbol ? [w.symbol] : []));
  const multNotes = wrappers.filter((w) => Number(w.sharesMultiplier) !== 1 && w.symbol);

  const section = (label: string, tokens: WrapperDto[], intro?: ReactNode) =>
    tokens.length > 0 && (
      <section style={{ marginTop: 28 }}>
        <h2>
          {label}{' '}
          <span className="faint" style={{ fontWeight: 400 }}>
            · {tokens.length} {tokens.length === 1 ? 'wrapper' : 'wrappers'}
          </span>
        </h2>
        {intro}
        <WrapperTable tokens={tokens} convergence={convergence} />
      </section>
    );

  return (
    <main>
      <LivePricesProvider symbols={symbols}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 24,
            flexWrap: 'wrap',
            marginBottom: 20,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
              <h1 className="mono">{underlying.ticker}</h1>
              <span className="muted">{underlying.name}</span>
            </div>
            <div className="faint" style={{ fontSize: 12, marginTop: 2 }}>
              {[underlying.isin, underlying.exchange].filter(Boolean).join(' · ') ||
                'ISIN/exchange not recorded'}
            </div>
          </div>
          <LiveHeader tokens={legendTokens} initialStale={initialStale} />
        </div>

        <div className="asset-layout" data-side={String(perpMarket != null)}>
        <div style={{ minWidth: 0 }}>
        {chartDto.tokens.length > 0 && (
          <UnifiedChart
            initial={chartDto}
            ticker={underlying.ticker}
            slugByTokenId={slugByTokenId}
            initialStale={initialStale}
            lastKnown={Object.fromEntries(
              chartWrappers.flatMap((w) => {
                const v = w.latest?.priceScaled != null ? Number(w.latest.priceScaled) : null;
                return v != null && v > 0
                  ? [[w.tokenId, { value: v, at: w.latest?.srcUpdatedAt ?? null }]]
                  : [];
              }),
            )}
          />
        )}

        {multNotes.length > 0 && (
          <section className="panel" style={{ padding: '12px 16px', marginTop: 16 }}>
            {multNotes.map((w) => (
              <p key={w.tokenId} className="muted" style={{ margin: '4px 0', fontSize: 13 }}>
                1 <span className="mono">{w.symbol}</span> represents{' '}
                <span className="mono">{fmtMultiplier(w.sharesMultiplier)}</span> shares
                {w.sharesMultiplierAt ? ` (as of ${fmtDate(w.sharesMultiplierAt)})` : ''} — which is
                why the token does not trade exactly at the share price.
              </p>
            ))}
          </section>
        )}

        {section(CATEGORY_LABEL.spot ?? 'Spot', spot)}
        {section(
          CATEGORY_LABEL.leveraged ?? 'Leveraged',
          leveraged,
          <div
            className="panel"
            style={{
              borderColor: 'var(--illiquid)',
              padding: '10px 14px',
              margin: '4px 0 12px',
              fontSize: 13,
            }}
          >
            2x/3x products drift away from spot by construction — do not compare them with the spot
            chart.
          </div>,
        )}
        {section(
          CATEGORY_LABEL.pre_ipo ?? 'Pre-IPO',
          preIpo,
          <PreIpoCompare tokens={preIpo} />,
        )}

        {wrappers.length === 0 && (
          <p className="muted">No confirmed token recorded for {underlying.ticker} yet.</p>
        )}
        </div>
        {perpMarket && (
          <aside className="asset-side">
            <TradePanel
              market={{
                id: perpMarket.id,
                address: marketPda(perpMarket.id).toBase58(),
                symbol: perpMarket.symbol,
                marketType: perpMarket.marketType,
                ticker: underlying.ticker,
                tokenSymbol: null,
                maxLeverageOpenX10: perpMarket.maxLeverageOpenX10,
              }}
              initialState={perpState}
              initialVault={vaultState}
              viewerAddress={viewerAddress}
            />
          </aside>
        )}
        </div>
      </LivePricesProvider>
    </main>
  );
}
