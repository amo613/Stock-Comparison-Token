// Übersicht (plan.md §11): die Tabelle IST die Seite. RSC, Daten direkt
// über @ssc/shared-Queries; Filter leben in der URL (teilbare Links).

import Link from 'next/link';
import type { ReactNode } from 'react';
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
        Alle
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
        nur vergleichbare (≥2)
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
  const [stats, underlyings] = await Promise.all([
    loadOverviewStats(db),
    listUnderlyings(db, { ...filter, limit: LIMIT }),
  ]);
  const tokenRows = await tokensForUnderlyings(
    db,
    underlyings.map((u) => u.id),
  );
  const rows = buildOverviewRows(underlyings, tokenRows);
  const now = new Date();
  const hasFilter = Boolean(filter.q || filter.category || filter.tradability || filter.comparable);

  return (
    <main>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 12 }}>
        <h1>Tokenisierte Aktien im Vergleich</h1>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          {fmtNum(stats.tokens)} Token · {fmtNum(stats.comparable)} Underlyings mit ≥2 Emittenten ·
          Referenz on-chain
        </p>
      </div>

      <div className="statstrip" style={{ marginTop: 16 }}>
        <div>
          <div className="label">Underlyings</div>
          <div className="value">{fmtNum(stats.underlyings)}</div>
        </div>
        <div>
          <div className="label">Vergleichbar (≥2)</div>
          <div className="value">{fmtNum(stats.comparable)}</div>
        </div>
        <div>
          <div className="label">Liquide Token</div>
          <div className="value">{fmtNum(stats.liquidTokens)}</div>
        </div>
        <div>
          <div className="label">24h-Volumen</div>
          <div className="value">{fmtUsdCompact(stats.volume24hUsd)}</div>
        </div>
        <div>
          <div className="label">Mit Live-Referenz</div>
          <div className="value">{fmtNum(stats.withReference)}</div>
        </div>
      </div>

      <FilterBar p={filter} />

      <table className="data sticky-head">
        <thead>
          <tr>
            <th>Ticker</th>
            <th>Emittenten</th>
            <th className="num">Preis</th>
            <th className="num">Spread</th>
            <th className="num">Liquidität</th>
            <th className="num">24h-Vol.</th>
            <th>Ampel</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="muted" style={{ padding: '28px 12px' }}>
                {filter.q
                  ? `Keine Treffer für „${filter.q}“.`
                  : 'Keine Underlyings für die gewählten Filter.'}{' '}
                {hasFilter && (
                  <Link href="/" style={{ color: 'var(--violet-bright)' }}>
                    Filter zurücksetzen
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
            Weitere laden
          </Link>
        </div>
      )}
    </main>
  );
}
