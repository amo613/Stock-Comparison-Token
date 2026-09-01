// Pyth über Hermes. plan.md §3.3: jeder Preis kommt mit Confidence und
// Publish-Zeit; außerhalb der Handelszeiten liefert Pyth nichts Aktuelles —
// Staleness IST die Sitzungserkennung.
// Messung 5 (MEASUREMENTS.md): seit 26.08.2026 verlangen ALLE Preis-Routen
// einen API-Key (401 ohne); nur die Feed-Suche /v2/price_feeds ist keyless.
import { env } from '../env.ts';

const HERMES_BASE = 'https://hermes.pyth.network';

const priceHeaders = (): Record<string, string> =>
  env.PYTH_API_KEY ? { authorization: `Bearer ${env.PYTH_API_KEY}` } : {};

export interface PythPrice {
  feedId: string;
  price: number;
  conf: number;
  publishTime: Date;
}

interface HermesParsedPrice {
  id: string;
  price: { price: string; conf: string; expo: number; publish_time: number };
}

export const getLatestPrices = async (feedIds: string[]): Promise<PythPrice[]> => {
  if (feedIds.length === 0) return [];
  const params = new URLSearchParams();
  for (const id of feedIds) params.append('ids[]', id);
  const res = await fetch(`${HERMES_BASE}/v2/updates/price/latest?${params}`, {
    headers: priceHeaders(),
  });
  if (!res.ok) throw new Error(`hermes latest: HTTP ${res.status}`);
  const body = (await res.json()) as { parsed: HermesParsedPrice[] };
  return body.parsed.map((p) => ({
    feedId: p.id,
    price: Number(p.price.price) * 10 ** p.price.expo,
    conf: Number(p.price.conf) * 10 ** p.price.expo,
    publishTime: new Date(p.price.publish_time * 1000),
  }));
};

/** Hermes kennt Klassen-Aktien nur mit Bindestrich: BRK.B -> BRK-B. */
export const normalizeEquitySymbol = (s: string): string =>
  s.toUpperCase().replace(/\./g, '-');

export interface PythFeedMeta {
  feedId: string;
  symbol: string; // z.B. 'Equity.US.AAPL/USD'
  baseSymbol: string; // 'AAPL' — abgeleitet aus symbol (attributes.base existiert NICHT)
}

/** Feed-Suche für die Registry (keyless). Messung 5: Abdeckung 39/40 Top-Titel. */
export const searchEquityFeeds = async (query: string): Promise<PythFeedMeta[]> => {
  const params = new URLSearchParams({ query: normalizeEquitySymbol(query), asset_type: 'equity' });
  const res = await fetch(`${HERMES_BASE}/v2/price_feeds?${params}`);
  if (!res.ok) throw new Error(`hermes price_feeds: HTTP ${res.status}`);
  const body = (await res.json()) as {
    id: string;
    attributes: { symbol?: string; base?: string };
  }[];
  return body.map((f) => ({
    feedId: f.id,
    symbol: f.attributes.symbol ?? '',
    baseSymbol:
      f.attributes.base ??
      f.attributes.symbol?.match(/^Equity\.[A-Z]+\.(.+)\/USD$/)?.[1] ??
      '',
  }));
};

export const isStale = (publishTime: Date, maxAgeMin: number, now = new Date()): boolean =>
  now.getTime() - publishTime.getTime() > maxAgeMin * 60_000;
