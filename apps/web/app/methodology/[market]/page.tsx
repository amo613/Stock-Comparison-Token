// Methodik je Markt (PERP-CONCEPT A.7, P6 „öffentlich herleitbar"): Formel, Quellen,
// Publikations-Takt, Stale-Regeln, Band und die On-Chain-Parameter dieses Markts —
// plus die letzten Rohticks und der Link auf die index-history-API. RSC.
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPerpIndexHistory } from '@ssc/shared/db/queries/perp';
import { deviationBp } from '@ssc/shared/perp/constants';
import { readMarkets } from '../../../features/perp/chain.ts';
import { listPerpMarkets, type PerpMarketRow } from '../../../features/perp/markets.ts';
import { MARKET_TYPE_LABEL, PHASE_LABEL, qualityFlags } from '../../../features/perp/quality.ts';
import { getDb } from '../../../lib/db.ts';
import { bpsClass, fmtAge, fmtBps, fmtNum, fmtUsd } from '../../../lib/fmt.ts';
import { getRedis } from '../../../lib/redis.ts';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ market: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { market } = await params;
  return { title: `Methodology · ${market.toUpperCase()}` };
}

const Formula = ({ children }: { children: string }) => (
  <pre className="panel" style={{ margin: '12px 0 0', padding: '12px 16px', fontSize: 12.5, lineHeight: 1.7, overflowX: 'auto' }}>
    <code className="mono">{children}</code>
  </pre>
);

const Def = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl style={{ margin: '6px 0 0' }}>
    {rows.map(([k, v]) => (
      <div key={k} className="hairline-b" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 24px', padding: '10px 0' }}>
        <dt className="label" style={{ flex: '0 0 200px', paddingTop: 3 }}>
          {k}
        </dt>
        <dd className="muted" style={{ margin: 0, flex: '1 1 320px' }}>
          {v}
        </dd>
      </div>
    ))}
  </dl>
);

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section style={{ marginTop: 32 }}>
    <h2 style={{ margin: 0 }}>{title}</h2>
    {children}
  </section>
);

const FORMULA: Record<PerpMarketRow['marketType'], string> = {
  index: `index_M1 = reference_price × adjustment_factor
reference_price = Pyth push oracle on-chain (live) — no single print becomes the index
adjustment_factor = 1.0 until the first corporate action (splits/dividends adjust the factor, not the price)`,
  convergence: `execMid10k = (execBuy10k + execSell10k) / 2        Jupiter Ultra quotes of $10,000 each, both sides
spread_bp  = (execMid10k / fair − 1) × 10 000        fair = reference_price × multiplier
index_M2   = 10 000 + spread_bp                      offset index: positive by construction, all perp formulas unchanged
pipeline   = median of 3 rounds → EWMA τ = 10 min → clamp 250 bp/update → hard band ±2,500 bp`,
  pre_ipo: `index_M3 = liquidity-weighted median of the wrapper prices      exec-10k where available, else /price/v3 with a conf surcharge
conf_M3  = dispersion of the wrapper prices around the index
weights  = liquidity per wrapper, cap 60 % per wrapper · EWMA τ = 30 min`,
};

const SOURCES: Record<PerpMarketRow['marketType'], string> = {
  index: 'Pyth on-chain push oracle (16 hot-core feeds, read every 10 s) or Finnhub (delayed, flagged) for the long tail; NYSE calendar for sessions (24/5, RTH 09:30–16:00 ET).',
  convergence: 'Jupiter Ultra execution quotes at $10k both ways (never a pool mid) + the same reference rate and on-chain multiplier the wrapper table shows.',
  pre_ipo: 'Jupiter prices/quotes of every confirmed pre-IPO wrapper of the underlying, weighted by liquidity; there is no exchange price.',
};

const STALE: Record<PerpMarketRow['marketType'], string> = {
  index: 'Reference older than 15 min ⇒ fair_stale. Sat/Sun (Fri 20:00 ET → Sun 20:00 ET) the reference freezes: closed, no trading, no liquidation.',
  convergence: 'Quote outage: hold the last median, widen conf 1 bp/s beyond the 60 s cadence, halted after 300 s. Weekend: fair freezes (fair_stale), the index shows the weekend basis.',
  pre_ipo: 'No opens from 5 min of age, freeze from 30 min. Halted when no liquid wrapper source is left.',
};

export default async function MarketMethodologyPage({ params }: Props) {
  const { market: symbolParam } = await params;
  const db = getDb();
  const markets = await listPerpMarkets(db, getRedis());
  const m = markets.find((x) => x.symbol.toUpperCase() === symbolParam.toUpperCase());
  if (!m) notFound();
  const now = new Date();
  const [chain, ticks] = await Promise.all([
    readMarkets([m.id]).catch(() => new Map()),
    getPerpIndexHistory(db, m.id, new Date(now.getTime() - 3_600_000), now).catch(() => []),
  ]);
  const c = chain.get(m.id) ?? null;
  const p = c?.params ?? null;
  const isM2 = m.marketType === 'convergence';
  const idx = (v: number) => (isM2 ? fmtBps(v - 10_000) : fmtUsd(v));
  const lastTicks = ticks.slice(-20).reverse();

  return (
    <main>
      <p className="faint" style={{ margin: 0, fontSize: 12 }}>
        <Link href="/methodology" style={{ color: 'var(--violet)' }}>
          Methodology
        </Link>{' '}
        / {m.symbol}
      </p>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <h1 className="mono">{m.symbol}</h1>
        <span className="muted">
          {MARKET_TYPE_LABEL[m.marketType] ?? m.marketType} on{' '}
          <Link href={`/asset/${m.underlying.ticker}${isM2 ? `?convergence=${m.symbol}` : ''}`} style={{ color: 'var(--violet)' }}>
            {m.underlying.ticker}
          </Link>
          {m.tokenSymbol ? ` · wrapper ${m.tokenSymbol}` : ''}
        </span>
      </div>
      <div className="statstrip" style={{ marginTop: 16 }}>
        <div>
          <div className="label">Index now</div>
          <div className={`value${isM2 && m.index != null ? ` ${bpsClass(m.index - 10_000)}` : ''}`}>{m.index == null ? '—' : idx(m.index)}</div>
          <div className="faint" style={{ fontSize: 10.5 }}>
            {m.ts ? fmtAge(m.ts, now) : 'no tick yet'}
            {m.indexSource === 'db' ? ' · last DB tick' : ''}
          </div>
        </div>
        <div>
          <div className="label">Phase</div>
          <div className="value">{m.phase == null ? '—' : (PHASE_LABEL[m.phase] ?? m.phase)}</div>
        </div>
        <div>
          <div className="label">On-chain seq</div>
          <div className="value">{c ? fmtNum(Number(c.seq)) : '—'}</div>
          <div className="faint" style={{ fontSize: 10.5 }}>
            {c && c.indexTs > 0 ? `published ${fmtAge(new Date(c.indexTs * 1000), now)}` : 'not published'}
          </div>
        </div>
        <div>
          <div className="label">Max leverage now</div>
          <div className="value">{m.leverageMaxX10 == null ? '—' : `${fmtNum(m.leverageMaxX10 / 10)}x`}</div>
        </div>
      </div>

      <Section title="1 · Formula">
        <Formula>{FORMULA[m.marketType]}</Formula>
      </Section>

      <Section title="2 · Sources, cadence, staleness">
        <Def
          rows={[
            ['Data sources', SOURCES[m.marketType]],
            [
              'Publication cadence',
              'Off-chain engine ticks every 10 s; the on-chain publisher mirrors every change immediately and sends a heartbeat every 30 s during trading sessions. Sequence numbers increase by exactly one per publish — the chain is the only truth for seq.',
            ],
            ['Staleness rules', STALE[m.marketType]],
            [
              'Bounding band',
              p
                ? `Max ${fmtNum(p.maxIndexChangeBps / 100)} % per publish on-chain; the publisher stages larger gaps in steps of 90 % of the band (flag clamped). Drift breaker: more than ${fmtNum(p.driftLimitBps / 100)} % within ${fmtNum(p.driftWindowSec / 60)} min halts the market.`
                : 'on-chain parameters unavailable',
            ],
            ['Every tick is public', 'Each tick is stored with its inputs (sources, raw values, intermediate steps) — reproducible from public data.'],
          ]}
        />
      </Section>

      <Section title="3 · On-chain parameters of this market">
        {p ? (
          <Def
            rows={[
              ['Opening leverage', `${fmtNum(100_000 / p.initialMarginRthBps / 10)}× regular hours (${fmtNum(p.initialMarginRthBps / 100)} % initial margin), ${fmtNum(100_000 / p.initialMarginOffhoursBps / 10)}× otherwise (${fmtNum(p.initialMarginOffhoursBps / 100)} %)`],
              ['Maintenance margin', `${fmtNum(p.maintenanceMarginBps / 100)} % of notional — below it, permissionless liquidation`],
              ['Fees', `open ${fmtNum(p.openFeeBps)} bp · close ${fmtNum(p.closeFeeBps)} bp · liquidation penalty ${fmtNum(p.liqFeeBps)} bp (${fmtNum(p.liqKeeperShareBps / 100)} % to the keeper) · opening fee floor $0.10`],
              ['Reserve (K4)', `${fmtNum(p.reserveBps / 100)} % of collateral is reserved in the vault as the maximum payout`],
              ['Caps', `open interest per side ${fmtNum(p.maxOiShareBps / 100)} % of vault capital · net skew ${p.maxSkewBps > 0 ? `${fmtNum(p.maxSkewBps / 100)} %` : 'off'} · both halved while insurance < 1 % of capital (caution mode)`],
              ['Price impact', `⌈notional / ${fmtUsd(Number(p.impactScalarUsd) / 1e6)}⌉ bp against the trader, max ${fmtNum(p.maxImpactBps)} bp`],
              ['Index age', `no opens from ${fmtNum(p.maxIndexAgeOpenSec)} s, no close or liquidation from ${fmtNum(p.maxIndexAgeCloseSec)} s`],
              ['Borrow', `${fmtNum(p.borrowRateHrCbps / 100)} bp/h at 100 % utilization, linear — both sides pay the vault, no funding between sides`],
              ['Position size', `${fmtUsd(Number(p.minPositionUsd) / 1e6)} – ${fmtUsd(Number(p.maxPositionUsd) / 1e6)} · min collateral ${fmtUsd(Number(p.minCollateralUsd) / 1e6)}`],
              ...(p.overrideInitialMarginBps > 0 && p.overrideUntilTs * 1000 > now.getTime()
                ? [['Earnings override', `opening capped at ${fmtNum(100_000 / p.overrideInitialMarginBps / 10)}× until ${new Date(p.overrideUntilTs * 1000).toLocaleString('en-US')}`] as [string, ReactNode]]
                : []),
            ]}
          />
        ) : (
          <p className="faint">On-chain state unavailable right now.</p>
        )}
      </Section>

      <Section title="4 · Last raw ticks (1 h)">
        <p className="muted" style={{ margin: '6px 0 12px' }}>
          Full history with inputs as JSON:{' '}
          <a href={`/api/perp/markets/${m.symbol}/index-history?range=1h&inputs=1`} className="mono" style={{ color: 'var(--violet)', fontSize: 12 }}>
            /api/perp/markets/{m.symbol}/index-history
          </a>
        </p>
        {lastTicks.length === 0 ? (
          <p className="faint">No ticks in the last hour.</p>
        ) : (
          <table className="data">
            <thead>
              <tr>
                <th>Time</th>
                <th className="num">Index</th>
                <th className="num">conf</th>
                <th>Phase</th>
                <th>Flags</th>
              </tr>
            </thead>
            <tbody>
              {lastTicks.map((t) => (
                <tr key={t.ts.toISOString()}>
                  <td className="faint">{t.ts.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })}</td>
                  <td className={`num${isM2 ? ` ${bpsClass(t.index - 10_000)}` : ''}`}>
                    {idx(t.index)}
                    {isM2 && <div className="faint" style={{ fontSize: 10.5 }}>offset {fmtNum(t.index)}</div>}
                  </td>
                  <td className="num">{t.conf == null ? '—' : isM2 ? `${fmtNum(t.conf)} bp` : fmtUsd(t.conf)}</td>
                  <td>{PHASE_LABEL[t.phase] ?? t.phase}</td>
                  <td className="faint">{qualityFlags(t.quality).join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {isM2 && lastTicks[0] && (
          <p className="faint" style={{ fontSize: 12, marginTop: 8 }}>
            Deviation shown = index − 10,000, currently {fmtBps(deviationBp(BigInt(Math.round(lastTicks[0].index * 1e6))))}.
          </p>
        )}
      </Section>
    </main>
  );
}
