'use client';
// Vergleichstabelle je Kategorie (Kategorien NIE mischen — die Seite ruft die
// Tabelle pro Abschnitt auf). Preisspalten flashen bei Live-Änderung
// (.flash-pos/.flash-neg via key-Remount), Zeilen sind aufklappbar.
import Link from 'next/link';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  AMPEL_LABEL,
  bpsClass,
  fmtAge,
  fmtBps,
  fmtNum,
  fmtUsd,
  fmtUsdCompact,
  ISSUER_COLOR,
  REFERENCE_COLOR,
} from '../../lib/fmt.ts';
import { useLive } from './live-context.tsx';
import { QuotePanel } from './quote-panel.tsx';
import { fmtMultiplier, redeemLabel, shortMint, type RouteDto, type WrapperDto } from './types.ts';

const COLS = 11;

const num = (v: string | null | undefined): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Flash bei Wertänderung: key-Remount startet die Animation neu. */
function FlashValue({
  value,
  text,
  className,
}: {
  value: number | null;
  text: string;
  className?: string;
}) {
  const prevRef = useRef<number | null>(null);
  const prev = prevRef.current;
  useEffect(() => {
    prevRef.current = value;
  }, [value]);
  const dir =
    value != null && prev != null && value !== prev
      ? value > prev
        ? 'flash-pos'
        : 'flash-neg'
      : '';
  return (
    <span key={value ?? 'leer'} className={`${className ?? ''} ${dir}`.trim() || undefined}>
      {text}
    </span>
  );
}

const routeText = (r: RouteDto): string => {
  const parts = [r.kind === 'amm' ? 'AMM (DEX)' : 'Emittent (Mint/Redeem)'];
  if (!r.isAvailable) parts.push('nicht verfügbar');
  if (r.requiresKyc != null) parts.push(r.requiresKyc ? 'KYC nötig' : 'ohne KYC');
  if (r.minSizeUsd != null) parts.push(`ab ${fmtUsd(r.minSizeUsd)}`);
  return parts.join(' · ');
};

function Row({ w }: { w: WrapperDto }) {
  const { prices } = useLive();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const msg = w.symbol ? prices.get(w.symbol) : undefined;
  const mult = num(w.sharesMultiplier) ?? 1;
  // Live-Nachricht gewinnt komplett — null darin bleibt null (nie alte Werte
  // als frisch ausgeben, nie 0 erfinden).
  const priceScaled = msg !== undefined ? msg.priceScaled : num(w.latest?.priceScaled);
  const spread = msg !== undefined ? msg.spreadBps : (w.latest?.spreadVsFairBps ?? null);
  const fair =
    msg !== undefined
      ? msg.fairValue != null && mult > 0
        ? msg.fairValue / mult
        : null
      : num(w.latest?.refPrice);
  const age = msg !== undefined ? (msg.srcUpdatedAt ?? msg.ts) : (w.latest?.srcUpdatedAt ?? null);

  const execScaled = (raw: string | null | undefined): number | null => {
    const n = num(raw);
    return n != null && mult > 0 ? n / mult : null;
  };

  const copyMint = (e: MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(w.mint).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const label = w.symbol ?? w.mint;
  return (
    <>
      <tr className="clickable" onClick={() => setOpen((o) => !o)}>
        <td>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '2px 5px', border: 'none' }}
              aria-expanded={open}
              aria-label={`Details zu ${label} ${open ? 'schließen' : 'anzeigen'}`}
              onClick={(e) => {
                e.stopPropagation();
                setOpen((o) => !o);
              }}
            >
              <svg
                width="10"
                height="10"
                viewBox="0 0 10 10"
                aria-hidden
                style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform 120ms ease' }}
              >
                <path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
            <span
              aria-hidden
              style={{
                width: 7,
                height: 7,
                borderRadius: 99,
                background: ISSUER_COLOR[w.issuer.slug] ?? REFERENCE_COLOR,
                flex: 'none',
              }}
            />
            <Link
              href={`/emittenten/${w.issuer.slug}`}
              onClick={(e) => e.stopPropagation()}
              style={{ color: 'var(--violet-bright)' }}
            >
              {w.issuer.name}
            </Link>
          </span>
        </td>
        <td className="mono">
          {w.symbol ?? '—'}
          {w.leverageFactor != null && (
            <span className="badge" style={{ marginLeft: 8 }}>
              {w.leverageFactor}× {w.leverageDirection === 'short' ? 'Short' : 'Long'}
            </span>
          )}
        </td>
        <td className="num">
          <FlashValue value={priceScaled} text={fmtUsd(priceScaled)} />
          <span className="faint" style={{ marginLeft: 8, fontSize: 11 }} suppressHydrationWarning>
            {fmtAge(age)}
          </span>
        </td>
        <td className="num">{fmtUsd(fair)}</td>
        <td className="num">
          {/* Spread NIE ohne Handelbarkeits-Kontext (DESIGN.md Regel 3) */}
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <FlashValue value={spread} text={fmtBps(spread)} className={bpsClass(spread)} />
            <span className="ampel" data-t={w.tradability}>
              {AMPEL_LABEL[w.tradability]}
            </span>
          </span>
        </td>
        <td className="num">{fmtUsd(execScaled(w.latest?.execPrice1k))}</td>
        <td className="num">{fmtUsd(execScaled(w.latest?.execPrice10k))}</td>
        <td className="num">{fmtUsd(execScaled(w.latest?.execPrice100k))}</td>
        <td className="num">{fmtUsdCompact(w.latest?.liquidityUsd)}</td>
        <td className="num">{fmtNum(w.latest?.traders24h)}</td>
        <td className="num" title="Aktien je Token">
          {fmtMultiplier(w.sharesMultiplier)}
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={COLS} style={{ background: 'var(--bg1)', padding: '14px 16px' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                gap: 20,
              }}
            >
              <div>
                <div className="label" style={{ marginBottom: 8 }}>
                  Zugangswege
                </div>
                {w.routes.length === 0 ? (
                  <p className="faint" style={{ margin: 0, fontSize: 12 }}>
                    keine Zugangswege erfasst
                  </p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: 13 }}>
                    {w.routes.map((r) => (
                      <li key={r.kind} style={{ marginBottom: 4 }}>
                        {routeText(r)}
                        {r.notes && (
                          <span className="faint" style={{ display: 'block', fontSize: 12 }}>
                            {r.notes}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <p style={{ margin: '10px 0 0', fontSize: 13 }}>
                  <span className="label" style={{ marginRight: 6 }}>
                    Einlösung
                  </span>
                  {redeemLabel(w.issuer)}
                </p>
              </div>

              <div>
                <div className="label" style={{ marginBottom: 8 }}>
                  Multiplikator
                </div>
                <p className="mono" style={{ margin: '0 0 6px', fontSize: 13 }}>
                  {fmtMultiplier(w.sharesMultiplier)} Aktien je Token
                  {w.sharesMultiplierAt && (
                    <span className="faint" style={{ marginLeft: 6, fontSize: 11 }}>
                      (Stand {new Date(w.sharesMultiplierAt).toLocaleDateString('de-DE')})
                    </span>
                  )}
                </p>
                {w.history.length === 0 ? (
                  <p className="faint" style={{ margin: 0, fontSize: 12 }}>
                    keine Änderungen erfasst
                  </p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12 }} className="muted">
                    {w.history
                      .slice(-5)
                      .reverse()
                      .map((h) => (
                        <li key={h.changedAt}>
                          {new Date(h.changedAt).toLocaleDateString('de-DE')}{' '}
                          <span className="mono">{fmtMultiplier(h.multiplier)}</span>
                          {h.source && <span className="faint"> · {h.source}</span>}
                        </li>
                      ))}
                  </ul>
                )}
                <p style={{ margin: '10px 0 0', fontSize: 13 }}>
                  <span className="label" style={{ marginRight: 6 }}>
                    Mint
                  </span>
                  <span className="mono">{shortMint(w.mint)}</span>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ marginLeft: 8, padding: '2px 8px', fontSize: 11 }}
                    aria-label="Mint-Adresse kopieren"
                    onClick={copyMint}
                  >
                    {copied ? 'kopiert' : 'kopieren'}
                  </button>
                </p>
              </div>

              <QuotePanel mint={w.mint} multiplier={mult} />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export function WrapperTable({ tokens }: { tokens: WrapperDto[] }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="data">
        <thead>
          <tr>
            <th>Emittent</th>
            <th>Symbol</th>
            <th className="num">Preis (skaliert)</th>
            <th className="num">Fairer Wert</th>
            <th className="num">Spread</th>
            <th className="num">exec. 1k</th>
            <th className="num">exec. 10k</th>
            <th className="num">exec. 100k</th>
            <th className="num">Liquidität</th>
            <th className="num">Trader 24h</th>
            <th className="num">Mult.</th>
          </tr>
        </thead>
        <tbody>
          {tokens.map((w) => (
            <Row key={w.tokenId} w={w} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
