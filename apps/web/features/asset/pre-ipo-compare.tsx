// Pre-IPO: Rechtsqualitäts-Gegenüberstellung PROMINENT über der Tabelle
// (plan.md §2: gleicher Name, völlig andere Rechtsqualität — der
// PreStocks-Vorfall steht in den risk_notes des Emittenten).
// Server Component — Aufklappen läuft über natives <details>.
import Link from 'next/link';
import { redeemLabel, type WrapperDto } from './types.ts';

const CUT = 140;

export function PreIpoCompare({ tokens }: { tokens: WrapperDto[] }) {
  return (
    <div className="panel" style={{ padding: 16, marginBottom: 16 }}>
      <h2 style={{ marginBottom: 4 }}>Rechtsqualität im Vergleich</h2>
      <p className="muted" style={{ margin: '0 0 14px', fontSize: 13 }}>
        Gleicher Name, andere Ansprüche: Was der Token rechtlich verbrieft, unterscheidet sich je
        Emittent erheblich — vor dem Vergleich der Preise lesen.
      </p>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(auto-fit, minmax(230px, 1fr))`,
          gap: 16,
        }}
      >
        {tokens.map((w) => (
          <div
            key={w.tokenId}
            style={{ borderLeft: '1px solid var(--line-strong)', paddingLeft: 14 }}
          >
            <div style={{ marginBottom: 8 }}>
              <Link
                href={`/emittenten/${w.issuer.slug}`}
                style={{ color: 'var(--violet-bright)', fontWeight: 600 }}
              >
                {w.issuer.name}
              </Link>
              {w.symbol && (
                <span className="mono faint" style={{ marginLeft: 8, fontSize: 12 }}>
                  {w.symbol}
                </span>
              )}
            </div>
            <p style={{ margin: '0 0 6px', fontSize: 13 }}>
              <span className="label" style={{ marginRight: 6 }}>
                Instrument
              </span>
              {w.issuer.instrumentType ?? 'unbekannt'}
            </p>
            <p style={{ margin: '0 0 6px', fontSize: 13 }}>
              <span className="label" style={{ marginRight: 6 }}>
                Einlösung
              </span>
              {redeemLabel(w.issuer)}
            </p>
            {w.issuer.riskNotes ? (
              w.issuer.riskNotes.length > CUT ? (
                <details style={{ fontSize: 13 }}>
                  <summary style={{ cursor: 'pointer' }} className="muted">
                    {w.issuer.riskNotes.slice(0, CUT)}… <span className="faint">(Details)</span>
                  </summary>
                  <p className="muted" style={{ margin: '6px 0 0' }}>
                    {w.issuer.riskNotes}
                  </p>
                </details>
              ) : (
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                  {w.issuer.riskNotes}
                </p>
              )
            ) : (
              <p className="faint" style={{ margin: 0, fontSize: 12 }}>
                keine Risikohinweise erfasst
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
