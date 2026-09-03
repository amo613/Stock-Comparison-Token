// Übersicht (plan.md §11): die Tabelle IST die Seite. RSC, Daten direkt
// über @ssc/shared-Queries; Filter leben in der URL (teilbare Links).

import Link from 'next/link';
import type { ReactNode } from 'react';
import { listActivePerpMarkets } from '@ssc/shared/db/queries/perp';
import { listUnderlyings, tokensForUnderlyings } from '@ssc/shared/db/queries/underlyings';
import { ClickableRow } from '../features/overview/clickable-row.tsx';
import {
  CATEGORIES,
  TRADABILITIES,
  overviewHref,
  parseOverviewParams,
  type OverviewParams,
} from '../features/overview/params.ts';
import { buildOverviewRows } from '../features/overview/rows.ts';
import { SearchField } from '../features/overview/search.tsx';
import { loadOverviewStats } from '../features/overview/stats.ts';
import { getDb } from '../lib/db.ts';
import {
  AMPEL_LABEL,
  CATEGORY_LABEL,
  ISSUER_COLOR,
  bpsClass,
  fmtAge,
  fmtBps,
  fmtNum,
  fmtUsd,
  fmtUsdCompact,
} from '../lib/fmt.ts';

export const dynamic = 'force-dynamic';

const LIMIT = 100;

const smallLine = { fontSize: 10.5, lineHeight: 1.4 } as const;

function Chip({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link className="chip" data-active={active ? 'true' : undefined} href={href}>
      {children}
    </Link>
  );
}

function Divider() {
  return <span aria-hidden style={{ width: 1, alignSelf: 'stretch', background: 'var(--line-strong)' }} />;
}

function FilterBar({ p }: { p: OverviewParams }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, margin: '18px 0 14px' }}>
      <div style={{ width: 230 }}>
        <SearchField params={p} />
      </div>
      <Divider />
      <Chip href={overviewHref(p, { category: undefined })} active={!p.category}>
        All
      </Chip>
      {CATEGORIES.map((c) => (
        <Chip key={c} href={overviewHref(p, { category: c })} active={p.category === c}>
          {CATEGORY_LABEL[c] ?? c}
        </Chip>
      ))}
      <Divider />
      {TRADABILITIES.map((t) => (
        <Chip
          key={t}
          href={overviewHref(p, { tradability: p.tradability === t ? undefined : t })}
          active={p.tradability === t}
        >
          {AMPEL_LABEL[t] ?? t}
        </Chip>
      ))}
      <Divider />
      <Chip
        href={overviewHref(p, { comparable: p.comparable ? undefined : true })}
        active={p.comparable === true}
      >
        comparable only (≥2)
      </Chip>
    </div>
  );
}

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filter = parseOverviewParams(await searchParams);
  const db = getDb();
  const [stats, underlyings, perpMarkets] = await Promise.all([
    loadOverviewStats(db),
    listUnderlyings(db, { ...filter, limit: LIMIT }),
    listActivePerpMarkets(db).catch(() => []),
  ]);
  const tokenRows = await tokensForUnderlyings(
    db,
    underlyings.map((u) => u.id),
  );
  const rows = buildOverviewRows(underlyings, tokenRows);
  const now = new Date();
  // PERP-CONCEPT A.7: dezenter Marker je Underlying mit Perp-Markt; Konvergenz-Märkte
  // (A.2) verlinken die Spread-Zelle direkt in das aufgeklappte Panel.
  const perpByTicker = new Map<string, { convergence: string | null }>();
  for (const m of perpMarkets) {
    const entry = perpByTicker.get(m.ticker) ?? { convergence: null };
    if (m.marketType === 'convergence' && !entry.convergence) entry.convergence = m.symbol;
    perpByTicker.set(m.ticker, entry);
  }
  const hasFilter = Boolean(filter.q || filter.category || filter.tradability || filter.comparable);

  return (
    <main>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 12 }}>
        <h1>Tokenized stocks, compared</h1>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          {fmtNum(stats.tokens)} tokens · {fmtNum(stats.comparable)} underlyings with ≥2 issuers ·
          reference prices read on-chain
        </p>
      </div>

      <div className="statstrip" style={{ marginTop: 16 }}>
        <div>
          <div className="label">Underlyings</div>
          <div className="value">{fmtNum(stats.underlyings)}</div>
        </div>
        <div>
          <div className="label">Comparable (≥2)</div>
          <div className="value">{fmtNum(stats.comparable)}</div>
        </div>
        <div>
          <div className="label">Liquid tokens</div>
          <div className="value">{fmtNum(stats.liquidTokens)}</div>
        </div>
        <div>
          <div className="label">24h volume</div>
          <div className="value">{fmtUsdCompact(stats.volume24hUsd)}</div>
        </div>
        <div>
          <div className="label">With live reference</div>
          <div className="value">{fmtNum(stats.withReference)}</div>
        </div>
      </div>

      <FilterBar p={filter} />

      <table className="data sticky-head">
        <thead>
          <tr>
            <th>Ticker</th>
            <th>Issuers</th>
            <th className="num">Price</th>
            <th className="num">Spread</th>
            <th className="num">Liquidity</th>
            <th className="num">24h vol.</th>
            <th>Tradability</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="muted" style={{ padding: '28px 12px' }}>
                {filter.q
                  ? `No matches for “${filter.q}”.`
                  : 'No underlyings for the selected filters.'}{' '}
                {hasFilter && (
                  <Link href="/" style={{ color: 'var(--violet-bright)' }}>
                    Reset filters
                  </Link>
                )}
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <ClickableRow key={r.ticker} href={`/asset/${r.ticker}`}>
              <td>
                <Link href={`/asset/${r.ticker}`} className="mono" style={{ fontWeight: 600 }}>
                  {r.ticker}
                </Link>
                {perpByTicker.has(r.ticker) && (
                  <span className="faint" title="Perp market active" aria-label="Perp market active" style={{ marginLeft: 6, fontSize: 11 }}>
                    ⇄
                  </span>
                )}
                <div
                  className="muted"
                  style={{
                    fontSize: 11,
                    maxWidth: 280,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {r.name}
                </div>
              </td>
              <td>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  {r.issuers.map((i) => (
                    <span
                      key={i.slug}
                      title={i.name}
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 99,
                        flex: 'none',
                        background: ISSUER_COLOR[i.slug] ?? 'var(--text2)',
                      }}
                    />
                  ))}
                  <span className="mono muted" style={{ fontSize: 12, marginLeft: 2 }}>
                    {r.issuers.length}
                  </span>
                </span>
              </td>
              <td className="num">
                {fmtUsd(r.priceScaled)}
                {r.priceScaled != null && (
                  <div className="faint" style={smallLine}>
                    {fmtAge(r.priceAge, now)}
                  </div>
                )}
              </td>
              <td className="num">
                <span className={bpsClass(r.spreadBps)}>{fmtBps(r.spreadBps)}</span>
                {perpByTicker.get(r.ticker)?.convergence && (
                  <Link
                    href={`/asset/${r.ticker}?convergence=${perpByTicker.get(r.ticker)!.convergence}`}
                    title="Trade the deviation — convergence market"
                    aria-label={`Trade the deviation of ${r.ticker}`}
                    style={{ marginLeft: 6, fontSize: 11, color: 'var(--violet)' }}
                  >
                    ⇄
                  </Link>
                )}
                {r.spreadCount > 1 && (
                  <div className="faint" style={smallLine}>
                    {fmtBps(r.spreadMinBps)} … {fmtBps(r.spreadMaxBps)}
                  </div>
                )}
              </td>
              <td className="num">{fmtUsdCompact(r.liquidityUsd)}</td>
              <td className="num">{fmtUsdCompact(r.volume24hUsd)}</td>
              <td>
                {r.tradability ? (
                  <span className="ampel" data-t={r.tradability}>
                    {AMPEL_LABEL[r.tradability] ?? r.tradability}
                  </span>
                ) : (
                  <span className="faint">—</span>
                )}
              </td>
            </ClickableRow>
          ))}
        </tbody>
      </table>

      {rows.length === LIMIT && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '18px 0 0' }}>
          <Link className="btn btn-ghost" href={overviewHref(filter, { offset: filter.offset + LIMIT })}>
            Load more
          </Link>
        </div>
      )}
    </main>
  );
}
