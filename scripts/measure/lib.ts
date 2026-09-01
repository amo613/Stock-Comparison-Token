// Dünne IO-Schicht der Messskripte: Tag-Cache, RPC-Batch, Pyth-Lookup,
// Verdikt-Persistenz. Jupiter Free-Tier = 1 RPS für die GANZE Organisation —
// der Tag-Endpunkt wird EINMAL geholt und als Datei-Cache wiederverwendet.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '@ssc/shared/env';
import type { JupiterToken } from '@ssc/shared/clients/jupiter';
import { getMultipleAccounts } from '@ssc/shared/clients/rpc';
import { decodeMint, type DecodedMint } from '@ssc/shared/solana/multiplier';
import { getLatestPrices, searchEquityFeeds, type PythFeedMeta, type PythPrice } from '@ssc/shared/clients/pyth';
import { exactBaseMatch, type UsdPriceSemantics } from './logic.ts';

export const CACHE_DIR = join(dirname(fileURLToPath(import.meta.url)), '.cache');
const TAG_CACHE_FILE = join(CACHE_DIR, 'tag-response.json');
const VERDICT_FILE = join(CACHE_DIR, 'usdprice-verdict.json');

/** Mindestabstand zwischen Jupiter-Calls (Free-Tier 1 RPS org-weit). */
export const JUPITER_MIN_GAP_MS = 1500;

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * GEMESSENER BEFUND (31.08.2026): `/tokens/v2/tag?query=stocks` liefert
 * HTTP 200 mit {"status":400,"message":"Invalid tag provided."} — der
 * Tag-Endpunkt akzeptiert nur eine Whitelist (lst, verified). Die Token
 * TRAGEN den Tag "stocks" aber (search-Endpunkt zeigt ihn). Funktionierender
 * Ein-Call-Weg: query=verified holen und clientseitig auf tags∋stocks filtern.
 */
export const TAG_ENDPOINT = 'https://api.jup.ag/tokens/v2/tag?query=verified';
export const STOCKS_TAG = 'stocks';

export interface TagCache {
  fetchedAt: string; // ISO — Referenzzeitpunkt für updatedAt-Alter (Messung 4)
  endpoint: string; // der tatsächlich funktionierende Pfad
  verifiedBytes: number; // volle dekomprimierte Payload der verified-Liste
  wireBytes: number | null; // Content-Length-Header (komprimiert), falls gesetzt
  verifiedCount: number; // Token in der verified-Liste gesamt
  stocksBytes: number; // Re-Serialisierung nur der stocks-Token (Vergleichswert)
  tokens: JupiterToken[]; // nur tags∋stocks (~1190)
}

/**
 * Stocks-Universum aus dem Datei-Cache; nur beim allerersten Lauf ein echter
 * Jupiter-Call. Bewusst roh gefetcht (nicht über shared getTaggedTokens, s.
 * Befund oben), um Payload-Größen exakt zu messen (Messung 4).
 */
export const loadTagCache = async (): Promise<TagCache> => {
  try {
    const cached = JSON.parse(readFileSync(TAG_CACHE_FILE, 'utf8')) as TagCache;
    if (Array.isArray(cached.tokens)) {
      console.log(`[tag-cache] wiederverwendet: ${cached.tokens.length} stocks-Token, geholt ${cached.fetchedAt}`);
      return cached;
    }
  } catch {
    /* kein (lesbarer) Cache — einmalig holen */
  }
  const res = await fetch(TAG_ENDPOINT, { headers: { 'x-api-key': env.JUPITER_API_KEY } });
  const text = await res.text();
  if (!res.ok) throw new Error(`jupiter tag?query=verified: HTTP ${res.status} ${text.slice(0, 500)}`);
  const body = JSON.parse(text) as unknown;
  // Jupiter antwortet auch auf Fehler mit HTTP 200 und einem Fehlerobjekt — nie cachen.
  if (!Array.isArray(body)) {
    throw new Error(`jupiter tag?query=verified: kein Array — Body: ${text.slice(0, 500)}`);
  }
  const verified = body as JupiterToken[];
  const stocks = verified.filter((t) => t.tags?.includes(STOCKS_TAG));
  if (stocks.length === 0) throw new Error('verified-Liste enthält keine tags∋stocks-Token — Filter/Endpunkt prüfen');
  const contentLength = res.headers.get('content-length');
  const cache: TagCache = {
    fetchedAt: new Date().toISOString(),
    endpoint: TAG_ENDPOINT,
    verifiedBytes: Buffer.byteLength(text),
    wireBytes: contentLength == null ? null : Number(contentLength),
    verifiedCount: verified.length,
    stocksBytes: Buffer.byteLength(JSON.stringify(stocks)),
    tokens: stocks,
  };
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(TAG_CACHE_FILE, JSON.stringify(cache));
  console.log(
    `[tag-cache] frisch geholt: ${cache.verifiedCount} verified (${cache.verifiedBytes} Bytes), ` +
      `davon ${stocks.length} stocks-Token`,
  );
  return cache;
};

export interface MintInfo {
  mint: string;
  owner: string | null;
  decoded: DecodedMint | null;
}

/** Mint-Konten in EINEM RPC-Call lesen und dekodieren (Technik aus Messung 1). */
export const fetchMints = async (mints: string[]): Promise<MintInfo[]> => {
  const accounts = await getMultipleAccounts(mints);
  return mints.map((mint, i) => {
    const acc = accounts[i] ?? null;
    return acc
      ? { mint, owner: acc.owner, decoded: decodeMint(acc.data, acc.owner) }
      : { mint, owner: null, decoded: null };
  });
};

export interface FeedLookup {
  feed: PythFeedMeta | null;
  error: string | null;
}

/**
 * Je Ticker eine Hermes-Feed-Suche (sequenziell); HTTP-Fehler wörtlich.
 * Klassen-Aktien: Hermes findet "BRK.B" nur als "BRK-B" (gemessen) —
 * zweiter Versuch mit Punkt->Bindestrich, exakter Match bleibt Pflicht.
 */
export const findFeeds = async (tickers: string[]): Promise<Map<string, FeedLookup>> => {
  const out = new Map<string, FeedLookup>();
  for (const t of tickers) {
    try {
      let feed = exactBaseMatch(await searchEquityFeeds(t), t);
      const alt = t.replace(/\./g, '-');
      if (!feed && alt !== t) {
        await sleep(150);
        feed = exactBaseMatch(await searchEquityFeeds(alt), t);
      }
      out.set(t, { feed, error: null });
    } catch (e) {
      out.set(t, { feed: null, error: String(e) });
    }
    await sleep(150); // Hermes unkritisch, trotzdem sequenziell und höflich
  }
  return out;
};

/** Alle gefundenen Feeds in EINEM Hermes-Call preisen; Map feedId -> Preis. */
export const priceFeeds = async (feedIds: string[]): Promise<Map<string, PythPrice>> => {
  const prices = await getLatestPrices(feedIds);
  return new Map(prices.map((p) => [p.feedId, p]));
};

export interface RefPrice {
  price: number;
  source: 'pyth' | 'yahoo';
  asOf: Date;
}

/** Yahoo-Finance-Chart-Meta (keyless): letzter regulärer Kurs + Zeitstempel. */
const yahooQuote = async (ticker: string): Promise<RefPrice> => {
  const res = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=1d&interval=1d`,
    { headers: { 'user-agent': 'Mozilla/5.0' } },
  );
  if (!res.ok) throw new Error(`yahoo ${ticker}: HTTP ${res.status}`);
  const body = (await res.json()) as {
    chart?: { result?: { meta?: { regularMarketPrice?: number; regularMarketTime?: number } }[] };
  };
  const meta = body.chart?.result?.[0]?.meta;
  const price = meta?.regularMarketPrice;
  const time = meta?.regularMarketTime;
  if (typeof price !== 'number' || !(price > 0) || typeof time !== 'number') {
    throw new Error(`yahoo ${ticker}: kein regularMarketPrice im Response`);
  }
  return { price, source: 'yahoo', asOf: new Date(time * 1000) };
};

/**
 * Referenzkurs je Ticker: primär Pyth (plan.md §3.3). GEMESSENER BEFUND
 * (31.08.2026): Hermes verlangt seit 26.08.2026 einen API-Key — alle
 * Preis-Routen antworten "HTTP 401 unauthorized" (die Feed-SUCHE ist weiter
 * keyless). Ohne PYTH_API_KEY springt EXPLIZIT und laut protokolliert
 * Yahoo Finance (Tagesschluss, keyless) als Stand-in ein — kein stiller
 * Fallback: Quelle steht an jedem Wert und im Verdikt.
 */
export const getReferencePrices = async (
  tickers: string[],
): Promise<{ ref: Map<string, RefPrice>; source: 'pyth' | 'yahoo'; feeds: Map<string, FeedLookup> }> => {
  const feeds = await findFeeds(tickers);
  const feedIds = [...feeds.values()].flatMap((f) => (f.feed ? [f.feed.feedId] : []));
  if (feedIds.length) {
    try {
      const prices = await priceFeeds(feedIds);
      const ref = new Map<string, RefPrice>();
      for (const t of tickers) {
        const feed = feeds.get(t)?.feed;
        const p = feed ? prices.get(feed.feedId) : undefined;
        if (p) ref.set(t, { price: p.price, source: 'pyth', asOf: p.publishTime });
        // ohne Feed/Preis: KEIN Eintrag — "kein Referenzkurs", nichts ersetzen
      }
      return { ref, source: 'pyth', feeds };
    } catch (e) {
      console.log(`Hermes-Preisabruf FEHLGESCHLAGEN (wörtlich): ${String(e)}`);
      console.log(
        'STAND-IN-REFERENZ: Yahoo Finance letzter regulärer Kurs — Hermes verlangt seit ' +
          '26.08.2026 einen API-Key (Befund für MEASUREMENTS.md); Quelle wird je Wert ausgewiesen.',
      );
    }
  } else {
    console.log('Kein einziger Pyth-Feed gefunden — Referenz kommt (laut protokolliert) von Yahoo Finance.');
  }
  const ref = new Map<string, RefPrice>();
  for (const t of tickers) {
    try {
      ref.set(t, await yahooQuote(t));
    } catch (e) {
      console.log(`  Referenz ${t}: FEHLSCHLAG ${String(e)} — kein Referenzkurs`);
    }
    await sleep(150);
  }
  return { ref, source: 'yahoo', feeds };
};

export interface StoredVerdict {
  verdict: Exclude<UsdPriceSemantics, 'inconclusive'>;
  usdprice_is_scaled: 0 | 1;
  decidedAt: string;
  referenceSource: 'pyth' | 'yahoo';
  perToken: { symbol: string; verdict: UsdPriceSemantics }[];
}

export const saveVerdict = (v: StoredVerdict): void => {
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(VERDICT_FILE, JSON.stringify(v, null, 2));
  console.log(`[verdict] gespeichert: usdPrice ist ${v.verdict} -> ${VERDICT_FILE}`);
};

/** Wirft, wenn Messung 2 noch kein Verdikt geliefert hat — kein stiller Default. */
export const loadVerdict = (): StoredVerdict => {
  try {
    return JSON.parse(readFileSync(VERDICT_FILE, 'utf8')) as StoredVerdict;
  } catch {
    throw new Error(
      'usdprice-verdict.json fehlt — erst measure-2-usdprice.ts mit eindeutigem ' +
        'Ergebnis laufen lassen (plan.md §1.1: ohne geklärte usdPrice-Semantik keine Normalisierung)',
    );
  }
};

/** Anzeige-Helfer: null/NaN als "—", nie erfundene Nullen. */
export const fmt = (n: number | null | undefined, digits = 4): string =>
  n == null || Number.isNaN(n) ? '—' : n.toFixed(digits);
