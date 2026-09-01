'use client';
// Unified Chart (plan.md §11): eine liveline-Serie je Wrapper (skaliert) +
// Referenzlinie „Fairer Wert"; darunter der Spread-Unterchart als zweite
// Instanz. Selbst gebaut laut plan.md §7: Stale-Overlay + Spread-Chart.
import dynamic from 'next/dynamic';
import { useRef, useState } from 'react';
import type { LivelineSeries } from 'liveline';
import {
  fmtAge,
  fmtBps,
  fmtUsd,
  ISSUER_COLOR,
  REF_SOURCE_LABEL,
  REFERENCE_COLOR,
} from '../../lib/fmt.ts';
import {
  CHART_WINDOWS,
  flatlineForWindow,
  latestRefSource,
  latestRefStale,
  mapChartPayload,
  rangeForWindow,
  spreadPoints,
  type ChartApiPayload,
  type ChartDto,
} from './chart-data.ts';
import { useLive } from './live-context.tsx';

// liveline rendert auf Canvas — nur im Browser laden.
const Liveline = dynamic(() => import('liveline').then((m) => m.Liveline), { ssr: false });

export function UnifiedChart({
  initial,
  ticker,
  slugByTokenId,
  initialStale,
  lastKnown,
}: {
  initial: ChartDto;
  ticker: string;
  slugByTokenId: Record<number, string>;
  initialStale: boolean;
  /** tokenId -> letzter bekannter skalierter Preis (token_latest), für Fenster ohne Trades */
  lastKnown: Record<number, { value: number; at: string | null }>;
}) {
  const [chart, setChart] = useState(initial);
  const [windowSecs, setWindowSecs] = useState(3_600);
  const [loading, setLoading] = useState(false);
  const requestRef = useRef(0);
  const { prices } = useLive();

  const handleWindow = (secs: number) => {
    setWindowSecs(secs);
    const req = ++requestRef.current;
    setLoading(true);
    fetch(`/api/underlyings/${encodeURIComponent(ticker)}/chart?range=${rangeForWindow(secs)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`chart ${res.status}`);
        const payload = (await res.json()) as ChartApiPayload;
        if (requestRef.current === req) setChart(mapChartPayload(payload, slugByTokenId));
      })
      .catch((err) => console.error('[chart]', err))
      .finally(() => {
        if (requestRef.current === req) setLoading(false);
      });
  };

  const fmtTime = (t: number): string => {
    const d = new Date(t * 1000);
    return windowSecs > 86_400
      ? d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })
      : d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  };

  const colorFor = (slug: string) => ISSUER_COLOR[slug] ?? REFERENCE_COLOR;

  // Hauptserien: skalierte Wrapper-Preise; value = letzter Live-Preis (lerp).
  // Serien ohne Punkte im Fenster: letzter Stand als gedimmte Flatline +
  // Hinweiszeile (Option 1+3) statt stiller Leere.
  const nowS = Math.floor(Date.now() / 1000);
  const flatHints: { symbol: string; value: number; at: string | null }[] = [];
  const series: LivelineSeries[] = chart.tokens.map((t) => {
    const live = t.symbol ? prices.get(t.symbol) : undefined;
    const lk = lastKnown[t.tokenId];
    const lastValue = live?.priceScaled ?? lk?.value ?? null;
    const flat = flatlineForWindow(t.points, windowSecs, nowS, lastValue);
    if (flat && lastValue != null) {
      flatHints.push({
        symbol: t.symbol ?? `#${t.tokenId}`,
        value: lastValue,
        at: live?.ts ?? lk?.at ?? null,
      });
      return {
        id: String(t.tokenId),
        data: flat,
        value: lastValue,
        color: `${colorFor(t.issuerSlug)}4d`, // gedimmt: kein Handel im Fenster
        label: `${t.symbol ?? `#${t.tokenId}`} · letzter Stand`,
      };
    }
    return {
      id: String(t.tokenId),
      data: t.points,
      value: live?.priceScaled ?? t.points[t.points.length - 1]?.value ?? 0,
      color: colorFor(t.issuerSlug),
      label: t.symbol ?? `#${t.tokenId}`,
    };
  });
  const lastRef = chart.reference[chart.reference.length - 1];
  if (lastRef) {
    series.push({
      id: 'fair',
      data: chart.reference.map((r) => ({ time: r.time, value: r.value })),
      value: lastRef.value, // Referenz kommt aus dem Fetch, nicht live (Pyth-Push)
      color: REFERENCE_COLOR,
      label: 'Fairer Wert',
    });
  }

  // Spread-Serien in bp; live via spreadBps aus der PriceMessage.
  const spreadSeries: LivelineSeries[] = chart.tokens.map((t) => {
    const points = spreadPoints(t.points, chart.reference);
    const live = t.symbol ? prices.get(t.symbol)?.spreadBps : null;
    return {
      id: `s${t.tokenId}`,
      data: points,
      value: live ?? points[points.length - 1]?.value ?? 0,
      color: colorFor(t.issuerSlug),
      label: t.symbol ?? `#${t.tokenId}`,
    };
  });

  const stale = latestRefStale(prices.values(), initialStale);
  const refSource = latestRefSource(prices.values(), chart.refSource);

  return (
    <section className="panel" style={{ padding: 16 }}>
      <div style={{ position: 'relative', height: 320 }}>
        <Liveline
          data={[]}
          value={0}
          series={series}
          theme="dark"
          window={windowSecs}
          windows={CHART_WINDOWS}
          onWindowChange={handleWindow}
          windowStyle="text"
          loading={loading}
          formatValue={(v) => fmtUsd(v)}
          formatTime={fmtTime}
          lineWidth={1.5}
          emptyText="keine Preisdaten im Zeitfenster"
        />
        {stale && (
          // Graue Stale-Hinterlegung (plan.md §7) — Hinweis steht zusätzlich im Header.
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(110, 106, 143, 0.12)',
              borderRadius: 'var(--radius)',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'center',
              pointerEvents: 'none',
            }}
          >
            <span className="badge" style={{ marginTop: 10, background: 'var(--bg1)' }}>
              Referenz eingefroren (Börse geschlossen)
            </span>
          </div>
        )}
      </div>

      {flatHints.length > 0 && (
        <div style={{ marginTop: 8 }}>
          {flatHints.map((h) => (
            <p
              key={h.symbol}
              className="faint"
              style={{ margin: '2px 0', fontSize: 12 }}
              suppressHydrationWarning
            >
              {h.symbol}: keine Trades im Zeitfenster — letzter Stand {fmtUsd(h.value)}
              {h.at ? ` (${fmtAge(h.at)})` : ''}
            </p>
          ))}
        </div>
      )}

      <div className="hairline-t" style={{ marginTop: 14, paddingTop: 12 }}>
        <div
          className="label"
          style={{ marginBottom: 8, display: 'flex', gap: 12, flexWrap: 'wrap' }}
        >
          <span>Spread vs. fairer Wert (bp)</span>
          {refSource != null && (
            <span style={{ textTransform: 'none', letterSpacing: 0 }}>
              Referenz: {REF_SOURCE_LABEL[refSource] ?? refSource}
            </span>
          )}
        </div>
        {chart.reference.length > 0 ? (
          <div style={{ height: 120 }}>
            <Liveline
              data={[]}
              value={0}
              series={spreadSeries}
              theme="dark"
              window={windowSecs}
              formatValue={(v) => fmtBps(v)}
              formatTime={fmtTime}
              lineWidth={1}
              seriesToggleCompact
              emptyText="kein Spread im Zeitfenster"
            />
          </div>
        ) : (
          <p className="faint" style={{ margin: 0, fontSize: 12 }}>
            kein Referenzkurs für {ticker}
          </p>
        )}
      </div>
    </section>
  );
}
