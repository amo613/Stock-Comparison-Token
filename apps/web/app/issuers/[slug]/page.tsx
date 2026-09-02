// Emittenten-Seite (Risiko-Layer, plan.md §10): handgepflegte Fakten zum
// Rechtskonstrukt + alle aktiven Token des Emittenten. RSC, Daten direkt
// über Drizzle (gleiches Muster wie /api/issuers/[slug]).
import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { and, asc, eq, sql } from 'drizzle-orm';
import { issuer, token, tokenLatest, underlying } from '@ssc/shared/db/schema';
import { getDb } from '../../../lib/db.ts';
import {
  AMPEL_LABEL,
  bpsClass,
  fmtAge,
  fmtBps,
  fmtUsd,
  fmtUsdCompact,
} from '../../../lib/fmt.ts';

export const dynamic = 'force-dynamic';

// plan.md §10: Registry-Alterswarnung nach 90 Tagen (wie /api/issuers/[slug]).
const NEEDS_REVIEW_AFTER_MS = 90 * 86_400_000;

type Issuer = typeof issuer.$inferSelect;

/** Einlösbarkeit aus den DB-Feldern — nichts erfinden, null bleibt '—'. */
const redeemability = (i: Issuer): string => {
  if (i.redeemable == null) return '—';
  if (!i.redeemable) return 'No';
  const kyc =
    i.redeemRequiresKyc == null ? '' : i.redeemRequiresKyc ? ' (KYC required)' : ' (no KYC)';
  if (i.redeemMinSizeUsd == null) return `Yes${kyc}`;
  // Minimum gilt nur für den Weg über den Emittenten — der Sekundärmarkt hat keins.
  return `Yes${kyc} — directly with the issuer from ${fmtUsd(i.redeemMinSizeUsd)}, no minimum on the secondary market`;
};

const reviewInfo = (reviewedAt: Date | null): { overdue: boolean; text: string } => {
  if (reviewedAt == null)
    return { overdue: true, text: 'Facts last reviewed: never — review overdue.' };
  const days = Math.floor((Date.now() - reviewedAt.getTime()) / 86_400_000);
  const rel = days === 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`;
  const overdue = Date.now() - reviewedAt.getTime() > NEEDS_REVIEW_AFTER_MS;
  return {
    overdue,
    text: `Facts last reviewed: ${rel}${overdue ? ' — review overdue.' : '.'}`,
  };
};

const ExternLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    style={{ color: 'var(--violet)', display: 'inline-flex', alignItems: 'center', gap: 5 }}
  >
    {children}
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
    </svg>
  </a>
);

const dlRow: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 24,
  padding: '10px 0',
};

export default async function IssuerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = getDb();
  const rows = await db.select().from(issuer).where(eq(issuer.slug, slug)).limit(1);
  const em = rows[0];
  if (!em) notFound();

  const tokens = await db
    .select({ token, underlying, latest: tokenLatest })
    .from(token)
    .leftJoin(underlying, eq(token.underlyingId, underlying.id))
    .leftJoin(tokenLatest, eq(tokenLatest.tokenId, token.id))
    .where(
      and(eq(token.issuerId, em.id), eq(token.isActive, true), eq(token.mappingConfirmed, true)),
    )
    // Top 50 nach Liquidität — backed hat 718 Token, alle zu rendern wären
    // ~800 KB HTML. Vollständige Liste lebt in der Übersicht mit Filtern.
    .orderBy(sql`${tokenLatest.liquidityUsd} DESC NULLS LAST`, asc(token.symbol))
    .limit(50);

  const review = reviewInfo(em.reviewedAt);
  const facts: [string, ReactNode][] = [
    ['Legal entity', em.legalEntity ?? '—'],
    ['Instrument type', em.instrumentType ?? '—'],
    ['Backing', em.collateralType ?? '—'],
    ['Custodian', em.custodian ?? '—'],
    ['Redeemability', redeemability(em)],
    // Ehrlich statt Zahl: bei Ondo ist der Primärmarktpreis nicht abrufbar.
    ['Primary market price public?', em.primaryPricePublic ? 'Yes' : 'Access not public'],
  ];
  const linkSources: [string, string | null][] = [
    ['Proof of reserves', em.proofOfReservesUrl],
    ['Attestation', em.attestationUrl],
    ['Legal documents', em.legalDocsUrl],
  ];
  const links = linkSources.filter((l): l is [string, string] => l[1] != null);

  return (
    <main>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <h1>{em.name}</h1>
        {em.instrumentType && <span className="badge">{em.instrumentType}</span>}
      </div>
      {(em.legalEntity || em.domicile) && (
        <p className="muted" style={{ margin: '4px 0 0' }}>
          {[em.legalEntity, em.domicile].filter(Boolean).join(' · ')}
        </p>
      )}
      <p
        className={review.overdue ? 'mono' : 'mono faint'}
        style={{ margin: '10px 0 0', fontSize: 12, ...(review.overdue && { color: 'var(--illiquid)' }) }}
      >
        {review.text}
      </p>

      <dl
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          columnGap: 48,
          margin: '20px 0 0',
        }}
      >
        {facts.map(([k, v]) => (
          <div key={k} className="hairline-b" style={dlRow}>
            <dt className="label" style={{ paddingTop: 3 }}>
              {k}
            </dt>
            <dd style={{ margin: 0, textAlign: 'right', maxWidth: '72%' }}>{v}</dd>
          </div>
        ))}
        <div className="hairline-b" style={{ ...dlRow, gridColumn: '1 / -1' }}>
          <dt className="label" style={{ paddingTop: 3 }}>
            Links
          </dt>
          <dd
            style={{
              margin: 0,
              display: 'flex',
              gap: 18,
              flexWrap: 'wrap',
              justifyContent: 'flex-end',
            }}
          >
            {links.length === 0
              ? '—'
              : links.map(([label, href]) => (
                  <ExternLink key={label} href={href}>
                    {label}
                  </ExternLink>
                ))}
          </dd>
        </div>
      </dl>

      {em.riskNotes && (
        <div className="panel" style={{ padding: '14px 18px', marginTop: 20 }}>
          <div className="label" style={{ marginBottom: 6 }}>
            Risk notes
          </div>
          <p className="muted" style={{ margin: 0 }}>
            {em.riskNotes}
          </p>
        </div>
      )}

      <h2 style={{ marginTop: 36 }}>Tokens by {em.name} (top 50 by liquidity)</h2>
      {tokens.length === 0 ? (
        <p className="muted">No active tokens with a confirmed mapping.</p>
      ) : (
        <table className="data">
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Underlying</th>
              <th className="num">Price (scaled)</th>
              <th className="num">Spread vs. fair</th>
              <th>Tradability</th>
              <th className="num">Liquidity</th>
            </tr>
          </thead>
          <tbody>
            {tokens.map(({ token: t, underlying: u, latest }) => (
              <tr key={t.mint}>
                <td className="mono">{t.symbol ?? '—'}</td>
                <td>
                  {u ? (
                    <>
                      <Link href={`/asset/${u.ticker}`} style={{ color: 'var(--violet)' }}>
                        {u.ticker}
                      </Link>{' '}
                      <span className="faint">{u.name}</span>
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="num">
                  {fmtUsd(latest?.priceScaled)}
                  {latest?.priceScaled != null && (
                    <span className="faint" style={{ marginLeft: 8, fontSize: 11 }}>
                      {fmtAge(latest.srcUpdatedAt)}
                    </span>
                  )}
                </td>
                <td className={`num ${bpsClass(latest?.spreadVsFairBps)}`}>
                  {fmtBps(latest?.spreadVsFairBps)}
                </td>
                <td>
                  <span className="ampel" data-t={t.tradability}>
                    {AMPEL_LABEL[t.tradability] ?? t.tradability}
                  </span>
                </td>
                <td className="num">{fmtUsdCompact(latest?.liquidityUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
