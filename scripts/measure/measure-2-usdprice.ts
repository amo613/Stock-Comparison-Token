// Messung 2 (plan.md §13.2): Ist Jupiters usdPrice roh oder Scaled-UI-skaliert?
// Vollscan aller stocks-Token: Multiplikator-Verteilung, dann für Token mit
// Multiplikator signifikant != 1: usdPrice (Tag-Cache) gegen Pyth-Kurs des
// Underlyings. usdPrice≈pyth => SKALIERT; usdPrice≈pyth×mult => ROH.
import { currentMultiplier } from '@ssc/shared/solana/multiplier';
import { isStale } from '@ssc/shared/clients/pyth';
import { parseSuffix, usdPriceVerdict, type UsdPriceSemantics } from './logic.ts';
import { fetchMints, fmt, getReferencePrices, loadTagCache, saveVerdict, sleep, type MintInfo } from './lib.ts';

const STALE_MAX_AGE_MIN = 15; // = CONFIG_DEFAULTS.stale_ref_max_age_min (db/queries/config.ts)
const MIN_MULT_DELTA = 0.02; // Multiplikator muss die Hypothesen trennen
const MAX_TESTED = 16;
// Tote Pools tragen Preis-Relikte von VOR dem Split — die würden systematisch
// das falsche Verdikt liefern. Nur Token mit echter Liquidität zählen.
const MIN_LIQ_FOR_VERDICT = 500;

const cache = await loadTagCache();

// Vollscan: alle Mints in 100er-Batches (Helius-RPC, unkritisch, sequenziell).
const infos: MintInfo[] = [];
for (let i = 0; i < cache.tokens.length; i += 100) {
  infos.push(...(await fetchMints(cache.tokens.slice(i, i + 100).map((t) => t.id))));
  await sleep(250);
}
const infoByMint = new Map(infos.map((x) => [x.mint, x]));

const withMult = cache.tokens.map((t) => {
  const info = infoByMint.get(t.id);
  const mult = info?.decoded?.scaledUi ? currentMultiplier(info.decoded) : null;
  return { token: t, mult };
});

// Multiplikator-Verteilung über das gesamte Universum (Nebenbefund).
const dist = { keinScaledUi: 0, exakt1: 0, bis1p: 0, bis5p: 0, bis20p: 0, ueber20p: 0, unter1: 0 };
for (const { mult } of withMult) {
  if (mult == null) dist.keinScaledUi++;
  else if (mult === 1) dist.exakt1++;
  else if (mult < 1) dist.unter1++;
  else if (mult <= 1.01) dist.bis1p++;
  else if (mult <= 1.05) dist.bis5p++;
  else if (mult <= 1.2) dist.bis20p++;
  else dist.ueber20p++;
}
console.log(`Multiplikator-Verteilung über ${withMult.length} stocks-Token: ${JSON.stringify(dist)}`);

const top = [...withMult]
  .filter((x) => x.mult != null)
  .sort((a, b) => Math.abs((b.mult ?? 1) - 1) - Math.abs((a.mult ?? 1) - 1))
  .slice(0, 15);
console.log('Top 15 nach |Multiplikator - 1| (Symbol, mult, usdPrice, liquidity):');
for (const x of top) {
  console.log(
    `  ${x.token.symbol.padEnd(10)} mult=${x.mult} usd=${fmt(x.token.usdPrice)} liq=${Math.round(x.token.liquidity ?? 0)}`,
  );
}

// Testbar: Multiplikator trennt die Hypothesen, Preis vorhanden, Ticker
// ableitbar. Nach LIQUIDITÄT sortiert — nur lebendige Pools haben
// vertrauenswürdige usdPrices (tote tragen Vor-Split-Relikte).
const testable = withMult
  .flatMap((x) => {
    const p = parseSuffix(x.token.symbol);
    return x.mult != null && Math.abs(x.mult - 1) >= MIN_MULT_DELTA && (x.token.usdPrice ?? 0) > 0 && p
      ? [{ token: x.token, mult: x.mult, ticker: p.ticker }]
      : [];
  })
  .sort((a, b) => (b.token.liquidity ?? 0) - (a.token.liquidity ?? 0))
  .slice(0, MAX_TESTED);

if (testable.length === 0) {
  console.log(
    `FEHLSCHLAG: kein Token mit |Multiplikator-1| >= ${MIN_MULT_DELTA} und Preis — ` +
      'usdPrice-Semantik heute empirisch nicht unterscheidbar, KEIN Verdikt gespeichert.',
  );
} else {
  console.log(`\nTestbare Token (|mult-1| >= ${MIN_MULT_DELTA}): ${testable.map((t) => t.token.symbol).join(', ')}`);

  const tickers = [...new Set(testable.map((t) => t.ticker))];
  const { ref, source } = await getReferencePrices(tickers);
  console.log(`Referenzquelle: ${source}`);

  const rows: Record<string, string>[] = [];
  const verdicts: { symbol: string; verdict: UsdPriceSemantics }[] = [];
  for (const t of testable) {
    const r = ref.get(t.ticker);
    if (!r) {
      console.log(`  ${t.token.symbol}: kein Referenzkurs für ${t.ticker} — übersprungen`);
      continue;
    }
    const usd = t.token.usdPrice ?? 0;
    const liquid = (t.token.liquidity ?? 0) >= MIN_LIQ_FOR_VERDICT;
    const v = usdPriceVerdict(usd, r.price, t.mult);
    if (liquid) verdicts.push({ symbol: t.token.symbol, verdict: v.verdict });
    rows.push({
      symbol: t.token.symbol,
      usdPrice: fmt(usd),
      ref: fmt(r.price),
      refQuelle: r.source,
      mult: fmt(t.mult, 6),
      liq: String(Math.round(t.token.liquidity ?? 0)),
      'usd/ref (≈1 => skaliert)': fmt(v.ratioScaled),
      'usd/(ref·mult) (≈1 => roh)': fmt(v.ratioRaw),
      verdict: v.verdict + (v.reason ? ` (${v.reason})` : ''),
      gewertet: liquid ? 'ja' : `nein (liq < ${MIN_LIQ_FOR_VERDICT})`,
      refAlt: r.source === 'pyth' ? `stale=${isStale(r.asOf, STALE_MAX_AGE_MIN)}` : `Stand ${r.asOf.toISOString()}`,
    });
  }
  console.table(rows);

  const decided = verdicts.filter((v) => v.verdict !== 'inconclusive');
  const scaled = decided.filter((v) => v.verdict === 'scaled').length;
  const raw = decided.filter((v) => v.verdict === 'raw').length;
  console.log(`Einzelverdikte: scaled=${scaled}, raw=${raw}, inconclusive=${verdicts.length - decided.length}`);

  if (decided.length > 0 && (scaled === 0 || raw === 0)) {
    const overall = scaled > 0 ? 'scaled' : 'raw';
    console.log(`GESAMTVERDIKT: usdPrice ist ${overall === 'scaled' ? 'SKALIERT' : 'ROH'} (Referenz: ${source})`);
    console.log(`EMPFEHLUNG config-Key usdprice_is_scaled = ${overall === 'scaled' ? 1 : 0} (NICHT automatisch geschrieben)`);
    saveVerdict({
      verdict: overall,
      usdprice_is_scaled: overall === 'scaled' ? 1 : 0,
      decidedAt: new Date().toISOString(),
      referenceSource: source,
      perToken: verdicts,
    });
  } else {
    console.log(
      'KEIN GESAMTVERDIKT: Einzelverdikte fehlen oder widersprechen sich — ' +
        'kein Verdikt gespeichert (kein stilles Raten).',
    );
  }
}
