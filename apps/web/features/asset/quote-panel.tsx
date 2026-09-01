'use client';
// Quote-Panel in der aufgeklappten Zeile: Größe + Seite wählen ->
// /api/tokens/[mint]/quote -> exec-Preis (skaliert) + Impact. Quote erst nach
// bewusster Wahl (jeder Abruf kostet einen Jupiter-Ultra-Call).
import { useEffect, useState } from 'react';
import { fmtPctSigned, fmtUsd } from '../../lib/fmt.ts';

const SIZES = ['1000', '10000', '100000'] as const;
type Size = (typeof SIZES)[number];
const SIZE_LABEL: Record<Size, string> = { '1000': '1k $', '10000': '10k $', '100000': '100k $' };

interface QuoteResult {
  execPrice: number | null; // roh
  priceImpactPct: string | null;
}

export function QuotePanel({ mint, multiplier }: { mint: string; multiplier: number }) {
  const [size, setSize] = useState<Size | null>(null);
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!size) return;
    let ignore = false;
    setLoading(true);
    setError(null);
    fetch(`/api/tokens/${mint}/quote?size=${size}&side=${side}`)
      .then(async (res) => {
        const json = (await res.json()) as QuoteResult & { error?: string };
        if (ignore) return;
        if (res.ok) {
          setQuote(json);
        } else {
          setQuote(null);
          setError(json.error ?? `Quote fehlgeschlagen (${res.status})`);
        }
      })
      .catch(() => {
        if (!ignore) {
          setQuote(null);
          setError('Quote nicht erreichbar');
        }
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [mint, size, side]);

  const execScaled =
    quote?.execPrice != null && multiplier > 0 ? quote.execPrice / multiplier : null;
  const impact = quote?.priceImpactPct != null ? Number(quote.priceImpactPct) : null;

  return (
    <div>
      <div className="label" style={{ marginBottom: 8 }}>
        Quote
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
        {SIZES.map((s) => (
          <button
            key={s}
            type="button"
            className="chip"
            data-active={String(size === s)}
            onClick={() => setSize(s)}
          >
            {SIZE_LABEL[s]}
          </button>
        ))}
        <span aria-hidden style={{ width: 8 }} />
        <button
          type="button"
          className="chip"
          data-active={String(side === 'buy')}
          onClick={() => setSide('buy')}
        >
          Kaufen
        </button>
        <button
          type="button"
          className="chip"
          data-active={String(side === 'sell')}
          onClick={() => setSide('sell')}
        >
          Verkaufen
        </button>
      </div>
      <div style={{ fontSize: 13, minHeight: 20 }}>
        {size == null ? (
          <span className="faint">Größe wählen — Quote wird live von Jupiter geholt.</span>
        ) : loading ? (
          <span className="faint">Quote wird geholt …</span>
        ) : error != null ? (
          <span className="neg">{error}</span>
        ) : quote != null ? (
          <span>
            exec. <span className="mono">{fmtUsd(execScaled)}</span>
            <span className="faint"> · Impact </span>
            <span className="mono">{fmtPctSigned(impact)}</span>
          </span>
        ) : null}
      </div>
      <button
        type="button"
        className="btn"
        disabled
        title="Handel folgt — Woche 6 (Wallet-Anbindung)"
        style={{ marginTop: 10 }}
      >
        In Wallet signieren
      </button>
    </div>
  );
}
