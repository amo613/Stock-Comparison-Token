// Asset-Seite (plan.md §11, Kernstück): eine Seite pro Underlying, alle
// Wrapper nebeneinander. RSC lädt direkt über @ssc/shared-Queries und
// serialisiert an die Client-Komponenten (ein WebSocket via Provider).
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { getChartSeries } from '@ssc/shared/db/queries/chart';
import { getMultiplierHistory } from '@ssc/shared/db/queries/tokens';
import {
  accessRoutesForTokens,
  getUnderlyingByTicker,
  tokensForUnderlyings,
} from '@ssc/shared/db/queries/underlyings';
import { scaleSeries } from '@ssc/shared/math/multiplier-history';
import { mapChartPayload } from '../../../features/asset/chart-data.ts';
import { LivePricesProvider } from '../../../features/asset/live-context.tsx';
import { LiveHeader, type LegendToken } from '../../../features/asset/live-header.tsx';
import { PreIpoCompare } from '../../../features/asset/pre-ipo-compare.tsx';
import { fmtMultiplier, type RouteDto, type WrapperDto } from '../../../features/asset/types.ts';
import { UnifiedChart } from '../../../features/asset/unified-chart.tsx';
import { WrapperTable } from '../../../features/asset/wrapper-table.tsx';
import { CATEGORY_LABEL } from '../../../lib/fmt.ts';
import { getDb } from '../../../lib/db.ts';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ ticker: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { ticker } = await params;
  return { title: `${ticker.toUpperCase()} — Wrapper im Vergleich` };
}

const iso = (d: Date | null | undefined): string | null => d?.toISOString() ?? null;

export default async function AssetPage({ params }: Props) {
  const { ticker } = await params;
  const db = getDb();
  // Roh wie in den API-Routen — Ticker sind alphanumerisch, upper() macht die DB.
  const underlying = await getUnderlyingByTicker(db, ticker);
  if (!underlying) notFound();

  const rows = await tokensForUnderlyings(db, [underlying.id]);
  const tokenIds = rows.map((r) => r.token.id);
  const now = new Date();
  const [routes, histories, chart] = await Promise.all([
    accessRoutesForTokens(db, tokenIds),
    Promise.all(rows.map((r) => getMultiplierHistory(db, r.token.id))),
    // Initial: raw, letzte 60 min (Zeitfenster „1h") — Rest lädt der Client nach.
    getChartSeries(db, underlying.id, 'raw', new Date(now.getTime() - 3_600_000), now),
  ]);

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
            · {tokens.length} Wrapper
          </span>
        </h2>
        {intro}
        <WrapperTable tokens={tokens} />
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
                'ISIN/Börse nicht erfasst'}
            </div>
          </div>
          <LiveHeader tokens={legendTokens} initialStale={initialStale} />
        </div>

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
                1 <span className="mono">{w.symbol}</span> verbrieft{' '}
                <span className="mono">{fmtMultiplier(w.sharesMultiplier)}</span> Aktien
                {w.sharesMultiplierAt
                  ? ` (Stand ${new Date(w.sharesMultiplierAt).toLocaleDateString('de-DE')})`
                  : ''}{' '}
                — deshalb notiert der Token nicht exakt zum Aktienkurs.
              </p>
            ))}
          </section>
        )}

        {section(CATEGORY_LABEL.spot ?? 'Spot', spot)}
        {section(
          CATEGORY_LABEL.leveraged ?? 'Gehebelt',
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
            2x/3x-Produkte laufen konstruktionsbedingt vom Spot weg — kein Vergleich mit dem
            Spot-Chart.
          </div>,
        )}
        {section(
          CATEGORY_LABEL.pre_ipo ?? 'Pre-IPO',
          preIpo,
          <PreIpoCompare tokens={preIpo} />,
        )}

        {wrappers.length === 0 && (
          <p className="muted">
            Für {underlying.ticker} ist noch kein bestätigter Token erfasst.
          </p>
        )}
      </LivePricesProvider>
    </main>
  );
}
