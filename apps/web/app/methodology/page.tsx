// Methodik (PERP-CONCEPT Kap. 4 A.7, P6 „öffentlich herleitbar"): wie
// Referenzrate und Perp-Indizes entstehen — Formeln, Quellen, Phasen, Flags,
// plus Live-Tabelle aller Märkte mit Link auf die Roh-Herleitung je Markt.
// RSC, Daten direkt über Drizzle + Redis (features/perp/markets.ts).
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { listPerpMarkets, type PerpMarketRow } from '../../features/perp/markets.ts';
import { MARKET_TYPE_LABEL, PHASE_LABEL, QUALITY_LABEL } from '../../features/perp/quality.ts';
import { getDb } from '../../lib/db.ts';
import { bpsClass, fmtAge, fmtBps, fmtNum, fmtUsd } from '../../lib/fmt.ts';
import { getRedis } from '../../lib/redis.ts';
import { jupiterBudgetKey, minuteBucket } from '@ssc/shared/redis';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Methodology',
  description: 'How the reference rate and the perp indices are derived — formulas, sources, phases, flags.',
};

const small = { fontSize: 10.5, lineHeight: 1.4 } as const;

const Section = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} style={{ marginTop: 40 }}>
    <h2 style={{ margin: 0 }}>{title}</h2>
    {children}
  </section>
);

/** Formeln in Mono, als Block — kein Fließtext. */
const Formula = ({ children }: { children: string }) => (
  <pre
    className="panel"
    style={{ margin: '12px 0 0', padding: '12px 16px', fontSize: 12.5, lineHeight: 1.7, overflowX: 'auto' }}
  >
    <code className="mono">{children}</code>
  </pre>
);

/** Definitionsliste mit Hairlines: Begriff links, Regel rechts. */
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

const Code = ({ children }: { children: ReactNode }) => (
  <code className="mono" style={{ fontSize: 12, color: 'var(--text0)' }}>
    {children}
  </code>
);

const FLAGS: [number, string, string, string][] = [
  [1, 'fair_stale', 'Reference older than its threshold, or the market is closed', 'M1: market closed/halted · M2: index shows the weekend basis'],
  [2, 'ampel_degraded', 'Wrapper below the “liquid” tradability tier (hysteresis confirmed)', 'no opens, market halted, wind-down'],
  [4, 'wide_conf', 'conf above the gate, or quotes disagree', 'no opens'],
  [8, 'clamped', 'Update limited to the band clamp', 'a real gap is priced in step by step, no single print gets through'],
];

const historyHref = (symbol: string) => `/api/perp/markets/${symbol}/index-history?range=1h&inputs=1`;

const IndexCell = ({ m }: { m: PerpMarketRow }) => {
  if (m.index == null) return <>—</>;
  if (m.marketType !== 'convergence') return <>{fmtUsd(m.index)}</>;
  // M2: Offset-Index — Anzeige zusätzlich als Abweichung in bp (Anzeige, kein Rechenpfad).
  const bp = m.index - 10_000;
  return (
    <>
      {fmtNum(m.index)}
      <div style={small} className={bpsClass(bp)}>
        {fmtBps(bp)}
      </div>
    </>
  );
};

const confText = (m: PerpMarketRow): string =>
  m.conf == null ? '—' : m.marketType === 'convergence' ? `${fmtNum(m.conf)} bp` : fmtUsd(m.conf);

/** Hebel 3: Jupiter-Calls der letzten abgeschlossenen Minute je Key (Redis, tolerant). */
const loadJupiterBudget = async () => {
  const bucket = minuteBucket(new Date(Date.now() - 60_000));
  const keys = (['A', 'B'] as const).flatMap((k) => [
    jupiterBudgetKey(k, bucket),
    jupiterBudgetKey(k, bucket, '429'),
  ]);
  try {
    const raw = await Promise.race([
      getRedis().mget(...keys),
      new Promise<null>((r) => setTimeout(() => r(null), 1500)),
    ]);
    if (!raw) return null;
    const n = (v: string | null) => Number(v ?? 0);
    return {
      bucket,
      A: { calls: n(raw[0] ?? null), rateLimited: n(raw[1] ?? null) },
      B: { calls: n(raw[2] ?? null), rateLimited: n(raw[3] ?? null) },
    };
  } catch {
    return null;
  }
};

export default async function MethodologyPage() {
  const [markets, budget] = await Promise.all([
    listPerpMarkets(getDb(), getRedis()),
    loadJupiterBudget(),
  ]);
  const now = new Date();

  return (
    <main>
      <h1>Methodology</h1>
      <p className="muted" style={{ margin: '4px 0 0', maxWidth: 760 }}>
        How the reference rate and the perp indices are derived. Every index value can be
        reproduced from public sources: formulas and parameters are listed here, and every tick is
        stored in the API together with its inputs. Status: V1, off-chain index engine — on-chain
        publishing follows.
      </p>

      <Section id="reference" title="1 · Reference rate — the fair value of a wrapper">
        <Formula>{`fair          = reference_price × multiplier      fair value of the token, in raw price units
scaled        = raw / multiplier                   displayed price “per share”
deviation_bp  = (raw / fair − 1) × 10 000          spread vs. fair — NULL when the reference is stale or missing`}</Formula>
        <Def
          rows={[
            [
              'Multiplier',
              <>
                Token-2022 scaled-UI-amount extension (TLV type 25), read directly from the mint,
                decoded as IEEE-754 <Code>f64</Code> little-endian. The pending value and its
                effective time are read as well — a split changes the multiplier, not the price.
              </>,
            ],
            [
              'Reference price · live',
              <>
                Pyth push oracle on-chain (program{' '}
                <Code>pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT</Code>, shard 1, PDA{' '}
                <Code>[shard u16 LE, feed_id]</Code>) for 16 hot-core feeds, read every 10 s.
                Label on the page: “Pyth · on-chain, live”.
              </>,
            ],
            [
              'Reference price · delayed',
              'Finnhub quotes (delayed by up to ~15 min) for the long tail. Label: “Finnhub · delayed”.',
            ],
            [
              'Staleness',
              <>
                Pyth: <Code>publish_time</Code> older than 15 min ⇒ stale. Finnhub: older than
                45 min ⇒ stale. The check is repeated on read — a stalled job cannot leave a
                “fresh” value behind.
              </>,
            ],
            [
              'NULL policy',
              'Stale ⇒ no spread (NULL, never 0), chart greyed out. No feed ⇒ “no reference price”. Nothing is silently substituted.',
            ],
          ]}
        />
      </Section>

      <Section id="m1" title="2 · M1 — index perp on the underlying">
        <Formula>{`index_M1 = reference_price_pyth × adjustment_factor
adjustment_factor = 1.0 until the first corporate action; splits and ordinary dividends are adjusted (Pyth is not split-adjusted)`}</Formula>
        <Def
          rows={[
            [
              'Phases · 24/5',
              <>
                Mon–Fri around the clock <Code>open</Code>: regular hours (9:30–16:00 ET) with
                the exchange price, overnight with real overnight prices from the same Pyth feed.
                Sat/Sun (Fri 20:00 ET to Sun 20:00 ET) <Code>closed</Code>: reference frozen, no
                trading — not even reduce-only, because closing against a frozen price would be a
                free option against the vault. <Code>halted</Code>: source down, drift breaker
                tripped, or a trading halt on the underlying.
              </>,
            ],
            [
              'Leverage tiers',
              <>
                Regular hours 5x (<Code>leverageMaxX10 = 50</Code>), overnight 2x (<Code>20</Code>),
                closed —. The cap applies to opening; existing positions run through the night
                and the weekend untouched.
              </>,
            ],
            [
              'Hardening',
              <>
                No single print becomes the index: jump quarantine — a jump above the threshold
                needs three consistent source updates. Band clamp 7.5% per update (flag{' '}
                <Code>clamped</Code>, next update no earlier than 30 s later). Overnight an
                additional band of ±20% around the last regular-hours close (= 1/leverage
                <sub>max</sub>). <Code>conf/price</Code> above 50 bp ⇒ treated as stale (flag{' '}
                <Code>wide_conf</Code>). No opens from 60 s of age, freeze from 5 min.
              </>,
            ],
          ]}
        />
      </Section>

      <Section id="m2" title="3 · M2 — convergence index (deviation wrapper ↔ fair)">
        <Formula>{`execMid10k = (execBuy10k + execSell10k) / 2       Jupiter Ultra quotes of $10,000 each, both sides
spread_bp  = (execMid10k / fair − 1) × 10 000
index_M2   = 10 000 + spread_bp                    offset index: positive by construction, all perp formulas unchanged`}</Formula>
        <Def
          rows={[
            [
              'Pipeline',
              <>
                Median over 3 quote rounds → EWMA τ = 10 min → clamp 250 bp per update (flag{' '}
                <Code>clamped</Code>) → hard band ±2,500 bp, beyond that settlement review.
              </>,
            ],
            [
              'Eligibility',
              <>
                Only wrappers in the “liquid” tradability tier: liquidity ≥ $25,000, ≥ 10 traders
                per 24 h, $10k impact ≤ 150 bp, hysteresis 3 runs up / 8 down. If the tier drops ⇒
                flag <Code>ampel_degraded</Code>, market halted, wind-down.
              </>,
            ],
            [
              'Why never mid',
              'A pool mid can be moved with a dust order — JELLY (~$12M vault damage) and POPCAT ($4.9M bad debt) happened exactly that way; an execution price at $10,000 of depth in both directions costs real inventory.',
            ],
            ['conf', 'max(half the execution spread, dispersion within the median window, age component).'],
            [
              'Quote outage',
              <>
                Hold the last median, widen conf linearly with age, after 300 s{' '}
                <Code>halted</Code>. No fallback to mid, no invented value.
              </>,
            ],
            [
              'Weekend',
              <>
                Open 24/7, 2x. <Code>fair</Code> freezes at Friday’s close (flag{' '}
                <Code>fair_stale</Code>); the wrappers keep trading — the index then shows the
                weekend basis.
              </>,
            ],
          ]}
        />
      </Section>

      <Section id="m3" title="4 · M3 — pre-IPO composite">
        <Formula>{`index_M3 = liquidity-weighted median of wrapper prices     exec-10k where available, otherwise Jupiter /price/v3 with a conf surcharge
conf_M3  = dispersion of the wrapper prices around the index`}</Formula>
        <Def
          rows={[
            ['Weights', 'Liquidity per wrapper, cap 60% per wrapper; outliers are weight-capped.'],
            ['Smoothing', 'EWMA τ = 30 min — pre-IPO composites move in hours, not seconds.'],
            ['Phases', 'Open 24/7, 2x. No opens from 5 min of age, freeze from 30 min.'],
            [
              'What the index is',
              'There is no exchange price — the composite is the index. conf makes visible how far apart the wrappers (and their legal structures) are.',
            ],
          ]}
        />
      </Section>

      <Section id="flags" title="5 · Quality flags">
        <p className="muted" style={{ margin: '6px 0 12px' }}>
          Bit flags in the <Code>quality</Code> field of every tick; the API also returns the
          names.
        </p>
        <table className="data">
          <thead>
            <tr>
              <th className="num">Bit</th>
              <th>Flag</th>
              <th>Meaning</th>
              <th>Effect</th>
            </tr>
          </thead>
          <tbody>
            {FLAGS.map(([bit, name, meaning, effect]) => (
              <tr key={name}>
                <td className="num">{bit}</td>
                <td className="mono">
                  {name}
                  <div className="faint" style={small}>
                    {QUALITY_LABEL[name]}
                  </div>
                </td>
                <td className="muted">{meaning}</td>
                <td className="muted">{effect}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section id="markets" title="6 · Live — all perp markets">
        <p className="muted" style={{ margin: '6px 0 12px' }}>
          Current index per market; the market name opens its own methodology page (formula,
          parameters, last ticks), “derivation” the raw ticks of the last hour with inputs. List as JSON:{' '}
          <a href="/api/perp/markets" className="mono" style={{ color: 'var(--violet)', fontSize: 12 }}>
            /api/perp/markets
          </a>
        </p>
        {markets.length === 0 ? (
          <p className="muted">No perp markets configured yet.</p>
        ) : (
          <table className="data">
            <thead>
              <tr>
                <th>Market</th>
                <th>Type</th>
                <th>Underlying</th>
                <th className="num">Index</th>
                <th className="num">conf</th>
                <th>Phase</th>
                <th className="num">Max leverage</th>
                <th>Flags</th>
                <th>Age</th>
                <th>Derivation</th>
              </tr>
            </thead>
            <tbody>
              {markets.map((m) => (
                <tr key={m.id}>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    <Link href={`/methodology/${m.symbol}`} style={{ color: 'var(--violet-bright)' }}>
                      {m.symbol}
                    </Link>
                    {m.tokenSymbol && (
                      <div className="faint" style={small}>
                        Wrapper {m.tokenSymbol}
                      </div>
                    )}
                  </td>
                  <td>{MARKET_TYPE_LABEL[m.marketType] ?? m.marketType}</td>
                  <td>
                    <Link href={`/asset/${m.underlying.ticker}`} style={{ color: 'var(--violet)' }}>
                      {m.underlying.ticker}
                    </Link>{' '}
                    <span className="faint">{m.underlying.name}</span>
                  </td>
                  <td className="num">
                    <IndexCell m={m} />
                  </td>
                  <td className="num">{confText(m)}</td>
                  <td>{m.phase == null ? '—' : (PHASE_LABEL[m.phase] ?? m.phase)}</td>
                  <td className="num">
                    {m.leverageMaxX10 == null ? '—' : `${fmtNum(m.leverageMaxX10 / 10)}x`}
                  </td>
                  <td>
                    {m.qualityFlags.length === 0 ? (
                      <span className="faint">—</span>
                    ) : (
                      <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
                        {m.qualityFlags.map((f) => (
                          <span key={f} className="badge mono" title={QUALITY_LABEL[f]}>
                            {f}
                          </span>
                        ))}
                      </span>
                    )}
                  </td>
                  <td className="faint" style={{ fontSize: 12 }}>
                    {fmtAge(m.ts, now)}
                    {m.indexSource === 'db' && ' · last DB tick'}
                  </td>
                  <td>
                    <a href={historyHref(m.symbol)} className="mono" style={{ color: 'var(--violet)', fontSize: 12 }}>
                      index-history
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section id="budget" title="7 · Jupiter budget — measured, not estimated">
        <p className="muted" style={{ margin: '6px 0 12px' }}>
          Two profiles, two separate limits (1 call/s each): key A carries prices and the registry,
          key B the Ultra quotes. Every call from worker and web is counted; shown here is the last
          completed minute.
        </p>
        {budget == null ? (
          <p className="faint">Counters unreachable (Redis).</p>
        ) : (
          <div className="statstrip">
            <div>
              <div className="label">Key A · prices</div>
              <div className="value">{fmtNum(budget.A.calls)}/min</div>
              <div className="faint" style={small}>
                429: {fmtNum(budget.A.rateLimited)} · limit 60/min
              </div>
            </div>
            <div>
              <div className="label">Key B · Ultra</div>
              <div className="value">{fmtNum(budget.B.calls)}/min</div>
              <div className="faint" style={small}>
                429: {fmtNum(budget.B.rateLimited)} · limit 60/min
              </div>
            </div>
            <div>
              <div className="label">Minute (UTC)</div>
              <div className="value mono" style={{ fontSize: 14 }}>
                {budget.bucket.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1-$2-$3 $4:$5')}
              </div>
            </div>
          </div>
        )}
      </Section>
    </main>
  );
}
