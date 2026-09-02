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
  title: 'Methodik',
  description: 'Wie Referenzrate und Perp-Indizes entstehen — Formeln, Quellen, Phasen, Flags.',
};

const small = { fontSize: 10.5, lineHeight: 1.4 } as const;

const Abschnitt = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} style={{ marginTop: 40 }}>
    <h2 style={{ margin: 0 }}>{title}</h2>
    {children}
  </section>
);

/** Formeln in Mono, als Block — kein Fließtext. */
const Formel = ({ children }: { children: string }) => (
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
  [1, 'fair_stale', 'Referenz älter als ihre Schwelle oder Börse zu', 'M1: Markt geschlossen/angehalten · M2: Index zeigt die Wochenend-Basis'],
  [2, 'ampel_degraded', 'Wrapper unter Ampel „liquide“ (Hysterese bestätigt)', 'kein Open, Markt angehalten, Wind-down'],
  [4, 'wide_conf', 'conf über dem Gate oder Quotes uneins', 'kein Open'],
  [8, 'clamped', 'Update auf den Band-Clamp begrenzt', 'echter Gap preist treppauf ein, kein Einzel-Print schlägt durch'],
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

export default async function MethodikPage() {
  const [markets, budget] = await Promise.all([
    listPerpMarkets(getDb(), getRedis()),
    loadJupiterBudget(),
  ]);
  const now = new Date();

  return (
    <main>
      <h1>Methodik</h1>
      <p className="muted" style={{ margin: '4px 0 0', maxWidth: 760 }}>
        Wie Referenzrate und Perp-Indizes entstehen. Jeder Indexwert ist aus öffentlichen Quellen
        herleitbar: Formeln und Parameter stehen hier, jeder Tick liegt samt Eingangsdaten in der
        API. Stand: V1, Off-Chain-Index-Engine — On-Chain-Publishing folgt.
      </p>

      <Abschnitt id="referenzrate" title="1 · Referenzrate — der faire Wert eines Wrappers">
        <Formel>{`fair          = referenzkurs × multiplikator        fairer Wert des Tokens, in rohen Preiseinheiten
skaliert      = roh / multiplikator                 angezeigter Preis „je Aktie“
abweichung_bp = (roh / fair − 1) × 10 000           Spread vs. fair — NULL, wenn die Referenz stale ist oder fehlt`}</Formel>
        <Def
          rows={[
            [
              'Multiplikator',
              <>
                Token-2022 Scaled-UI-Amount-Extension (TLV-Typ 25), direkt aus dem Mint gelesen,
                dekodiert als IEEE-754 <Code>f64</Code> little-endian. Pending-Wert und
                Wirksamkeitszeitpunkt werden mitgelesen — ein Split ändert den Multiplikator, nicht
                den Kurs.
              </>,
            ],
            [
              'Referenzkurs · live',
              <>
                Pyth Push-Oracle on-chain (Programm{' '}
                <Code>pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT</Code>, Shard 1, PDA{' '}
                <Code>[shard u16 LE, feed_id]</Code>) für 16 Hot-Core-Feeds, alle 10 s gelesen.
                Label auf der Seite: „Pyth · on-chain, live“.
              </>,
            ],
            [
              'Referenzkurs · verzögert',
              'Finnhub-Quotes (bis ~15 min verzögert) für den Long-Tail. Label: „Finnhub · verzögert“.',
            ],
            [
              'Staleness',
              <>
                Pyth: <Code>publish_time</Code> älter als 15 min ⇒ stale. Finnhub: älter als 45 min
                ⇒ stale. Beim Lesen wird erneut geprüft — ein stehender Job kann keinen „frischen“
                Wert hinterlassen.
              </>,
            ],
            [
              'NULL-Politik',
              'Stale ⇒ kein Spread (NULL, nie 0), Chart grau. Kein Feed ⇒ „kein Referenzkurs“. Nichts wird still ersetzt.',
            ],
          ]}
        />
      </Abschnitt>

      <Abschnitt id="m1" title="2 · M1 — Index-Perp auf das Underlying">
        <Formel>{`index_M1 = referenzkurs_pyth × adjustment_factor
adjustment_factor = 1,0 bis zur ersten Corporate Action; Splits und ordentliche Dividenden werden bereinigt (Pyth ist nicht splitbereinigt)`}</Formel>
        <Def
          rows={[
            [
              'Phasen · 24/5',
              <>
                Mo–Fr rund um die Uhr <Code>open</Code>: Handelszeit (9:30–16:00 ET) mit dem
                Börsenkurs, nachts mit echten Overnight-Preisen aus demselben Pyth-Feed. Sa/So
                (Fr 20:00 ET bis So 20:00 ET) <Code>closed</Code>: Referenz eingefroren, kein
                Handel — auch kein Reduce-only, weil Schließen gegen einen eingefrorenen Kurs eine
                Gratis-Option gegen den Vault wäre. <Code>halted</Code>: Quelle steht,
                Drift-Breaker ausgelöst oder Handels-Halt beim Underlying.
              </>,
            ],
            [
              'Hebel-Stufen',
              <>
                Handelszeit 5x (<Code>leverageMaxX10 = 50</Code>), Overnight 2x (<Code>20</Code>),
                geschlossen —. Der Hebel gilt für die Eröffnung; bestehende Positionen laufen über
                Nacht und übers Wochenende unangetastet weiter.
              </>,
            ],
            [
              'Härtung',
              <>
                Kein Einzel-Print wird Index: Sprung-Quarantäne — ein Sprung über der Schwelle
                braucht drei konsistente Quellen-Updates. Band-Clamp 7,5 % je Update (Flag{' '}
                <Code>clamped</Code>, Folge-Update frühestens nach 30 s). Overnight zusätzlich
                Band ±20 % um den letzten Schlusskurs der Handelszeit (= 1/Hebel<sub>max</sub>).{' '}
                <Code>conf/Kurs</Code> über 50 bp ⇒ wie stale (Flag <Code>wide_conf</Code>). Kein
                Open ab 60 s Alter, Freeze ab 5 min.
              </>,
            ],
          ]}
        />
      </Abschnitt>

      <Abschnitt id="m2" title="3 · M2 — Konvergenz-Index (Abweichung Wrapper ↔ fair)">
        <Formel>{`execMid10k = (execBuy10k + execSell10k) / 2       Jupiter-Ultra-Quotes über je 10 000 USD, beide Seiten
spread_bp  = (execMid10k / fair − 1) × 10 000
index_M2   = 10 000 + spread_bp                    Offset-Index: konstruktiv > 0, alle Perp-Formeln unverändert`}</Formel>
        <Def
          rows={[
            [
              'Pipeline',
              <>
                Median über 3 Quote-Runden → EWMA τ = 10 min → Clamp 250 bp je Update (Flag{' '}
                <Code>clamped</Code>) → Hard-Band ±2 500 bp, darüber Settlement-Review.
              </>,
            ],
            [
              'Zulassung',
              <>
                Nur Ampel-liquide Wrapper: Liquidität ≥ 25 000 USD, ≥ 10 Trader/24 h, 10k-Impact
                ≤ 150 bp, Hysterese 3 Läufe rauf / 8 runter. Fällt die Ampel ⇒ Flag{' '}
                <Code>ampel_degraded</Code>, Markt angehalten, Wind-down.
              </>,
            ],
            [
              'Warum nie Mid',
              'Ein Pool-Mid lässt sich mit einer Dust-Order verschieben — JELLY (~12 M USD Vault-Schaden) und POPCAT (4,9 M USD Bad Debt) sind genau so entstanden; ein Exec-Preis auf 10 000 USD Tiefe in beide Richtungen kostet echtes Inventar.',
            ],
            ['conf', 'max(halber Exec-Spread, Dispersion im Median-Fenster, Alterskomponente).'],
            [
              'Quote-Ausfall',
              <>
                Letzten Median halten, conf linear mit dem Alter aufweiten, nach 300 s{' '}
                <Code>halted</Code>. Kein Fallback auf Mid, kein erfundener Wert.
              </>,
            ],
            [
              'Wochenende',
              <>
                24/7 offen, 2x. <Code>fair</Code> friert am Freitag-Schluss ein (Flag{' '}
                <Code>fair_stale</Code>), die Wrapper handeln weiter — der Index zeigt dann die
                Wochenend-Basis.
              </>,
            ],
          ]}
        />
      </Abschnitt>

      <Abschnitt id="m3" title="4 · M3 — Pre-IPO-Composite">
        <Formel>{`index_M3 = liquiditätsgewichteter Median der Wrapper-Preise     exec-10k wo vorhanden, sonst Jupiter /price/v3 mit conf-Aufschlag
conf_M3  = Dispersion der Wrapper-Preise um den Index`}</Formel>
        <Def
          rows={[
            ['Gewichte', 'Liquidität je Wrapper, Cap 60 % je Wrapper; Ausreißer werden gewichtsgedeckelt.'],
            ['Glättung', 'EWMA τ = 30 min — Pre-IPO-Composites bewegen sich in Stunden, nicht Sekunden.'],
            ['Phasen', '24/7 offen, 2x. Kein Open ab 5 min Alter, Freeze ab 30 min.'],
            [
              'Was der Index ist',
              'Es gibt keinen Börsenkurs — der Composite ist der Index. conf macht sichtbar, wie uneins die Wrapper (und ihre Rechtskonstrukte) sind.',
            ],
          ]}
        />
      </Abschnitt>

      <Abschnitt id="flags" title="5 · Quality-Flags">
        <p className="muted" style={{ margin: '6px 0 12px' }}>
          Bitflags im Feld <Code>quality</Code> jedes Ticks; die API liefert zusätzlich die Namen.
        </p>
        <table className="data">
          <thead>
            <tr>
              <th className="num">Bit</th>
              <th>Flag</th>
              <th>Bedeutung</th>
              <th>Wirkung</th>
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
      </Abschnitt>

      <Abschnitt id="maerkte" title="6 · Live — alle Perp-Märkte">
        <p className="muted" style={{ margin: '6px 0 12px' }}>
          Aktueller Index je Markt; „Herleitung“ öffnet die Rohticks der letzten Stunde samt
          Eingangsdaten. Liste als JSON:{' '}
          <a href="/api/perp/markets" className="mono" style={{ color: 'var(--violet)', fontSize: 12 }}>
            /api/perp/markets
          </a>
        </p>
        {markets.length === 0 ? (
          <p className="muted">Noch keine Perp-Märkte angelegt.</p>
        ) : (
          <table className="data">
            <thead>
              <tr>
                <th>Markt</th>
                <th>Typ</th>
                <th>Underlying</th>
                <th className="num">Index</th>
                <th className="num">conf</th>
                <th>Phase</th>
                <th className="num">Hebel max</th>
                <th>Flags</th>
                <th>Alter</th>
                <th>Herleitung</th>
              </tr>
            </thead>
            <tbody>
              {markets.map((m) => (
                <tr key={m.id}>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    {m.symbol}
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
                    {m.indexSource === 'db' && ' · letzter DB-Tick'}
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
      </Abschnitt>

      <Abschnitt id="budget" title="7 · Jupiter-Budget — gemessen, nicht geschätzt">
        <p className="muted" style={{ margin: '6px 0 12px' }}>
          Zwei Profile, zwei getrennte Limits (je 1 Call/s): Key A trägt Preise und Registry,
          Key B die Ultra-Quotes. Gezählt wird jeder Call aus Worker und Web, hier die letzte
          abgeschlossene Minute.
        </p>
        {budget == null ? (
          <p className="faint">Zähler nicht erreichbar (Redis).</p>
        ) : (
          <div className="statstrip">
            <div>
              <div className="label">Key A · Preise</div>
              <div className="value">{fmtNum(budget.A.calls)}/min</div>
              <div className="faint" style={small}>
                429: {fmtNum(budget.A.rateLimited)} · Limit 60/min
              </div>
            </div>
            <div>
              <div className="label">Key B · Ultra</div>
              <div className="value">{fmtNum(budget.B.calls)}/min</div>
              <div className="faint" style={small}>
                429: {fmtNum(budget.B.rateLimited)} · Limit 60/min
              </div>
            </div>
            <div>
              <div className="label">Minute (UTC)</div>
              <div className="value mono" style={{ fontSize: 14 }}>
                {budget.bucket.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$3.$2.$1 $4:$5')}
              </div>
            </div>
          </div>
        )}
      </Abschnitt>
    </main>
  );
}
