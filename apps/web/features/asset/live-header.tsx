'use client';
// Kopfzeile rechts: Live-Dot (+ Stale-Hinweis) und je Wrapper ein
// Legenden-Badge — Farbpunkt in ISSUER_COLOR, Symbol, skalierter Preis live.
import { fmtUsd, ISSUER_COLOR, REFERENCE_COLOR } from '../../lib/fmt.ts';
import { latestRefStale } from './chart-data.ts';
import { useLive } from './live-context.tsx';

export interface LegendToken {
  symbol: string;
  issuerSlug: string;
  priceScaled: string | null; // Startwert aus token_latest
}

export function LiveHeader({
  tokens,
  initialStale,
}: {
  tokens: LegendToken[];
  initialStale: boolean;
}) {
  const { prices, connected } = useLive();
  const stale = latestRefStale(prices.values(), initialStale);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
        <span className="live-dot" data-stale={String(stale || !connected)} />
        <span className="muted">{connected ? 'live' : 'verbindet …'}</span>
        {stale && <span className="faint">Referenz eingefroren (Börse geschlossen)</span>}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' }}>
        {tokens.map((t) => {
          const msg = prices.get(t.symbol);
          // Live-Wert gewinnt; ohne Nachricht der Serverstand — nie 0 erfinden.
          const price = msg !== undefined ? msg.priceScaled : t.priceScaled;
          return (
            <span key={t.symbol} className="badge">
              <span
                aria-hidden
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 99,
                  background: ISSUER_COLOR[t.issuerSlug] ?? REFERENCE_COLOR,
                  flex: 'none',
                }}
              />
              <span className="mono">{t.symbol}</span>
              <span className="mono">{fmtUsd(price)}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
