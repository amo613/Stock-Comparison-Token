// Finnhub — verzögerte Referenzkurse für den Long Tail (Option A,
// MEASUREMENTS.md „Referenzkurs-Problem"). Free-Tier: 60 Calls/min, KEIN
// Batch-Endpunkt — der Aufrufer (delayed-refs-Job) drosselt selbst.
// Der Zeitstempel `t` der Quote ist unsere ehrliche publishTime: das
// tatsächliche Alter steht damit an jedem Wert (nie als „live" verkauft).
import { z } from 'zod';
import { env } from '../env.ts';

const BASE = 'https://finnhub.io/api/v1';

export interface FinnhubQuote {
  price: number;
  publishTime: Date; // Zeitstempel des Kurses (Feld t), NICHT Abrufzeit
  prevClose: number | null;
}

/** Eine Quote je Ticker. null = Symbol unbekannt/leer (Finnhub: c=0, t=0). */
export const getQuote = async (ticker: string): Promise<FinnhubQuote | null> => {
  if (!env.FINNHUB_API_KEY) throw new Error('FINNHUB_API_KEY fehlt');
  const params = new URLSearchParams({ symbol: ticker.toUpperCase() });
  const res = await fetch(`${BASE}/quote?${params}`, {
    headers: { 'X-Finnhub-Token': env.FINNHUB_API_KEY },
  });
  if (res.status === 429) throw new Error('finnhub: rate limited (429)');
  if (!res.ok) throw new Error(`finnhub quote ${ticker}: HTTP ${res.status}`);
  const body = (await res.json()) as { c?: number; pc?: number; t?: number };
  if (!body.c || !body.t || body.c <= 0) return null; // unbekanntes Symbol: ehrlich null
  return {
    price: body.c,
    publishTime: new Date(body.t * 1000),
    prevClose: body.pc && body.pc > 0 ? body.pc : null,
  };
};

export const hasFinnhubKey = (): boolean => Boolean(env.FINNHUB_API_KEY);

// Earnings-Kalender (PERP-CONCEPT Kapitel 3 Regel 9: Hebel-Override T−1 15:00 ET bis T+1 10:00 ET).
// Trust-Boundary: nur `date`/`symbol` werden gelesen, alles andere ignoriert.
const earningsSchema = z.object({
  earningsCalendar: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), symbol: z.string() })).default([]),
});

/** Earnings-Termine (YYYY-MM-DD) eines Tickers im Fenster [from, to]; leer für ETFs/unbekannte Symbole. */
export const getEarningsDates = async (ticker: string, from: string, to: string): Promise<string[]> => {
  if (!env.FINNHUB_API_KEY) throw new Error('FINNHUB_API_KEY fehlt');
  const params = new URLSearchParams({ symbol: ticker.toUpperCase(), from, to });
  const res = await fetch(`${BASE}/calendar/earnings?${params}`, { headers: { 'X-Finnhub-Token': env.FINNHUB_API_KEY } });
  if (res.status === 429) throw new Error('finnhub: rate limited (429)');
  if (!res.ok) throw new Error(`finnhub earnings ${ticker}: HTTP ${res.status}`);
  const body = earningsSchema.parse(await res.json());
  return [...new Set(body.earningsCalendar.filter((e) => e.symbol.toUpperCase() === ticker.toUpperCase()).map((e) => e.date))].sort();
};
