// Messung 3 (plan.md §13.3, §3.4): Normalisierungs-Beweis. Die gemessene
// Abweichungstabelle (MRNA ~28 % ...) roh vs. normalisiert neu rechnen.
// Erwartung: kollabiert weitgehend; was bleibt, ist echter Spread.
import { currentMultiplier } from '@ssc/shared/solana/multiplier';
import { normalizeUsdPrice, scaledPrice } from '@ssc/shared/math/pricing';
import { isStale } from '@ssc/shared/clients/pyth';
import { pctDiff } from './logic.ts';
import { fetchMints, fmt, getReferencePrices, loadTagCache, loadVerdict } from './lib.ts';

const STALE_MAX_AGE_MIN = 15; // = CONFIG_DEFAULTS.stale_ref_max_age_min
const TICKERS = ['MRNA', 'INTC', 'LLY', 'MU', 'SNDK'];
// Unterhalb dieser Schwelle unterscheiden sich roh- und skaliert-Interpretation
// numerisch um < 0,5 % — das Verdikt aus Messung 2 ist dann irrelevant.
const VERDICT_IRRELEVANT_DELTA = 0.005;

const cache = await loadTagCache();
const bySymbol = new Map(cache.tokens.map((t) => [t.symbol, t]));

const pairs = TICKERS.map((ticker) => ({
  ticker,
  x: bySymbol.get(`${ticker}x`),
  on: bySymbol.get(`${ticker}on`),
}));
for (const p of pairs) {
  if (!p.x || !p.on) console.log(`  ${p.ticker}: ${!p.x ? `${p.ticker}x fehlt` : `${p.ticker}on fehlt`} im Tag-Cache — übersprungen`);
}
const usable = pairs.flatMap((p) => (p.x && p.on ? [{ ticker: p.ticker, x: p.x, on: p.on }] : []));

const mints = usable.flatMap((p) => [p.x.id, p.on.id]);
const infos = await fetchMints(mints); // EIN RPC-Call
const multByMint = new Map(
  infos.map((i) => [i.mint, i.decoded?.scaledUi ? currentMultiplier(i.decoded) : null]),
);

// usdPrice-Semantik: Verdikt aus Messung 2 — oder bewiesene Irrelevanz.
const storedVerdict = (() => {
  try {
    return loadVerdict();
  } catch {
    return null;
  }
})();
const allMults = [...multByMint.values()].filter((m): m is number => m != null);
const maxMultDelta = allMults.length ? Math.max(...allMults.map((m) => Math.abs(m - 1))) : null;
let isScaled: boolean;
if (storedVerdict) {
  isScaled = storedVerdict.usdprice_is_scaled === 1;
  console.log(`usdPrice-Semantik aus Messung 2: ${storedVerdict.verdict} (usdprice_is_scaled=${storedVerdict.usdprice_is_scaled})`);
} else if (maxMultDelta != null && maxMultDelta < VERDICT_IRRELEVANT_DELTA) {
  isScaled = false;
  console.log(
    `Messung 2 hat KEIN Verdikt geliefert — hier aber bewiesen irrelevant: alle beteiligten ` +
      `Multiplikatoren liegen bei |mult-1| <= ${fmt(maxMultDelta * 100, 3)} % < ${VERDICT_IRRELEVANT_DELTA * 100} %. ` +
      'Roh- und Skaliert-Interpretation unterscheiden sich um weniger als das; Tabelle gilt für beide.',
  );
} else {
  throw new Error(
    `usdPrice-Verdikt fehlt und Multiplikatoren sind signifikant != 1 (max |mult-1| = ${maxMultDelta}) — ` +
      'erst Messung 2 mit eindeutigem Ergebnis (plan.md §1.1: kein stilles Raten)',
  );
}

const { ref, source } = await getReferencePrices(usable.map((p) => p.ticker));
console.log(`Referenzquelle: ${source}`);

const rows: Record<string, string>[] = [];
let maxRaw = 0;
let maxNorm = 0;
for (const p of usable) {
  const { x, on } = p;
  const pxX = x.usdPrice ?? 0;
  const pxOn = on.usdPrice ?? 0;
  const multX = multByMint.get(x.id) ?? null;
  const multOn = multByMint.get(on.id) ?? null;
  if (!(pxX > 0) || !(pxOn > 0) || multX == null || multOn == null) {
    console.log(`  ${p.ticker}: unvollständig (pxX=${pxX}, pxOn=${pxOn}, multX=${multX}, multOn=${multOn}) — übersprungen`);
    continue;
  }
  // Beide Preise gemäß Verdikt auf SKALIERTE Basis (Preis je Aktie) bringen:
  // shared normalizeUsdPrice liefert die Roh-Basis, scaledPrice teilt durch mult.
  const scaledX = scaledPrice(normalizeUsdPrice(pxX, multX, isScaled), multX);
  const scaledOn = scaledPrice(normalizeUsdPrice(pxOn, multOn, isScaled), multOn);
  if (scaledX == null || scaledOn == null) {
    console.log(`  ${p.ticker}: Multiplikator <= 0 — übersprungen`);
    continue;
  }
  const rawDev = pctDiff(pxOn, pxX);
  const normDev = pctDiff(scaledOn, scaledX);
  maxRaw = Math.max(maxRaw, Math.abs(rawDev));
  maxNorm = Math.max(maxNorm, Math.abs(normDev));

  const r = ref.get(p.ticker);
  rows.push({
    ticker: p.ticker,
    'usd x': fmt(pxX),
    'usd on': fmt(pxOn),
    'mult x': fmt(multX, 6),
    'mult on': fmt(multOn, 6),
    'roh Δ%': fmt(rawDev, 2),
    'skaliert x': fmt(scaledX),
    'skaliert on': fmt(scaledOn),
    'norm Δ%': fmt(normDev, 2),
    ref: r ? fmt(r.price) : 'kein Referenzkurs',
    refQuelle: r ? r.source : '—',
    'x vs ref %': r ? fmt(pctDiff(scaledX, r.price), 2) : '—',
    'on vs ref %': r ? fmt(pctDiff(scaledOn, r.price), 2) : '—',
    refStand: r ? (r.source === 'pyth' ? `stale=${isStale(r.asOf, STALE_MAX_AGE_MIN)}` : r.asOf.toISOString()) : '—',
  });
}
console.table(rows);
console.log(`max |roh Δ%| = ${fmt(maxRaw, 2)}  ->  max |norm Δ%| = ${fmt(maxNorm, 2)}`);
if (isScaled) {
  console.log(
    'BEFUND: usdPrice ist laut Messung 2 BEREITS skaliert — die Normalisierung auf die ' +
      'skalierte Basis ist mathematisch die Identität, die Roh-Tabelle IST die normalisierte Tabelle. ' +
      'Die §1-Abweichungen sind also KEINE Einheiten-Artefakte, sondern echte Marktabweichungen: ' +
      '"x vs ref"/"on vs ref" zeigen, welcher Wrapper vom Referenzkurs wegläuft (dünne Liquidität).',
  );
} else if (maxNorm < maxRaw / 2) {
  console.log('ERWARTUNG BESTÄTIGT: Abweichung kollabiert nach Normalisierung weitgehend; Rest = echter Spread.');
} else {
  console.log('ERWARTUNG NICHT BESTÄTIGT: Abweichung kollabiert NICHT — Verdikt/Decoder prüfen, KEIN Spread live schalten!');
}
