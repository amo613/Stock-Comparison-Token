// Messung 1 (plan.md §13.1): Multiplikator-Decoder gegen echte Mints
// verifizieren — f64 LE (NICHT u64), pending-Wert, Wirksamkeitszeitpunkt.
// Je 2 xStocks- und 2 Ondo-Mints; Gegencheck xStocks public API.
import { getAccountInfo } from '@ssc/shared/clients/rpc';
import {
  currentMultiplier,
  decodeMint,
  pendingMultiplier,
  TOKEN_2022_PROGRAM_ID,
} from '@ssc/shared/solana/multiplier';
import { getProducts } from '@ssc/shared/clients/xstocks';
import type { JupiterToken } from '@ssc/shared/clients/jupiter';
import { parseSuffix, type IssuerSuffix } from './logic.ts';
import { loadTagCache, sleep } from './lib.ts';

const cache = await loadTagCache();
const bySymbol = new Map(cache.tokens.map((t) => [t.symbol, t]));

const pickTwo = (issuer: IssuerSuffix, preferred: string[]): JupiterToken[] => {
  const chosen: JupiterToken[] = [];
  for (const s of preferred) {
    const t = bySymbol.get(s);
    if (t) chosen.push(t);
  }
  const more = cache.tokens
    .filter((t) => parseSuffix(t.symbol)?.issuer === issuer && !chosen.includes(t))
    .sort((a, b) => (b.liquidity ?? 0) - (a.liquidity ?? 0));
  chosen.push(...more);
  return chosen.slice(0, 2);
};

const picks = [...pickTwo('xstocks', ['AAPLx', 'TSLAx']), ...pickTwo('ondo', ['AAPLon', 'TSLAon'])];
if (picks.length < 4) {
  console.log(`WARNUNG: nur ${picks.length}/4 Testmints gefunden — Symbole im Tag-Response prüfen`);
}

const xstocksSymbols: string[] = [];

for (const token of picks) {
  console.log(`\n--- ${token.symbol} (${token.name}) mint=${token.id} tags=${JSON.stringify(token.tags)}`);
  const acc = await getAccountInfo(token.id);
  if (!acc) {
    console.log('  FEHLSCHLAG: getAccountInfo lieferte null (Konto existiert nicht?)');
    continue;
  }
  const decoded = decodeMint(acc.data, acc.owner);
  console.log(`  owner: ${acc.owner} (Token-2022: ${decoded.isToken2022})`);
  if (acc.owner !== TOKEN_2022_PROGRAM_ID) {
    console.log('  BEFUND: Owner ist NICHT das Token-2022-Programm — kein Scaled-UI möglich');
  }
  console.log(`  data: ${acc.data.length} Bytes, decimals=${decoded.decimals}, supply=${decoded.supply}`);
  console.log(`  TLV-Extensions: ${decoded.extensions.map((e) => `type=${e.type} len=${e.length}`).join(', ') || 'KEINE'}`);

  if (decoded.scaledUi) {
    const s = decoded.scaledUi;
    console.log(`  scaledUi.multiplier        = ${s.multiplier}`);
    console.log(`  scaledUi.newMultiplier     = ${s.newMultiplier}`);
    console.log(
      `  scaledUi.effectiveTs       = ${s.newMultiplierEffectiveTs}` +
        (s.newMultiplierEffectiveTs > 0 ? ` (${new Date(s.newMultiplierEffectiveTs * 1000).toISOString()})` : ''),
    );
    console.log(`  currentMultiplier()        = ${currentMultiplier(decoded)}`);
    const pending = pendingMultiplier(decoded);
    console.log(`  pendingMultiplier()        = ${pending ? `${pending.value} ab ${pending.effectiveAt.toISOString()}` : 'keiner'}`);

    // Gegenbeweis f64 vs u64: dieselben 8 Bytes als u64 LE gelesen.
    const ext = decoded.extensions.find((e) => e.type === 25 && e.length === 56);
    if (ext) {
      const view = new DataView(acc.data.buffer, acc.data.byteOffset, acc.data.byteLength);
      const asU64 = view.getBigUint64(ext.offset + 32, true);
      console.log(`  dieselben Bytes als u64 LE = ${asU64} (absurd => Beweis f64)`);
    }
    const m = currentMultiplier(decoded);
    console.log(`  Plausibilität ~1.0–1.5:    ${m >= 1.0 && m <= 1.5 ? 'JA' : `NEIN (${m})`}`);
  } else {
    console.log('  scaledUi: NULL — keine ScaledUiAmount-Extension mit type=25/len=56 gefunden.');
    // Befund für eine evtl. falsche Typ-Konstante: jede Extension mit
    // ausreichend Länge probeweise als f64 an Offset +32 interpretieren.
    const view = new DataView(acc.data.buffer, acc.data.byteOffset, acc.data.byteLength);
    for (const e of decoded.extensions) {
      if (e.length < 40) continue;
      const f = view.getFloat64(e.offset + 32, true);
      const plausible = f >= 0.5 && f <= 20 ? '  <-- PLAUSIBLER MULTIPLIKATOR-KANDIDAT' : '';
      console.log(`    Kandidat type=${e.type} len=${e.length}: f64@+32=${f}${plausible}`);
    }
  }

  if (parseSuffix(token.symbol)?.issuer === 'xstocks') xstocksSymbols.push(token.symbol);
  await sleep(250); // RPC unkritisch, trotzdem sequenziell
}

// --- Gegencheck xStocks public API (plan.md §4) --------------------------------
console.log('\n--- Gegencheck xStocks public API');
const probes: { label: string; run: () => Promise<unknown> }[] = [
  { label: 'shared getProducts() [/api/v2/public/products]', run: () => getProducts() },
  {
    label: 'GET https://api.backed.fi/api/v2/public/products/all',
    run: async () => {
      const r = await fetch('https://api.backed.fi/api/v2/public/products/all');
      if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
      return r.json();
    },
  },
  {
    label: 'GET https://api.backed.fi/api/v1/products',
    run: async () => {
      const r = await fetch('https://api.backed.fi/api/v1/products');
      if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
      return r.json();
    },
  },
];

let xstocksBody: unknown = null;
for (const probe of probes) {
  try {
    xstocksBody = await probe.run();
    console.log(`  OK: ${probe.label}`);
    break;
  } catch (e) {
    console.log(`  FEHLSCHLAG: ${probe.label} -> ${String(e).slice(0, 300)}`);
  }
  await sleep(250);
}

if (xstocksBody == null) {
  console.log('  Kein xStocks-Pfad erreichbar — Gegencheck entfällt (oben wörtlich dokumentiert).');
} else {
  const items: unknown[] = Array.isArray(xstocksBody)
    ? xstocksBody
    : Object.values(xstocksBody as Record<string, unknown>).find(Array.isArray) ?? [];
  console.log(`  Struktur: ${Array.isArray(xstocksBody) ? 'Array' : `Objekt mit Keys ${Object.keys(xstocksBody as object).join(',')}`}, ${items.length} Einträge`);
  const first = items[0];
  if (first) console.log(`  Beispiel-Eintrag: ${JSON.stringify(first).slice(0, 600)}`);
  for (const sym of xstocksSymbols) {
    const hit = items.find((p) => JSON.stringify(p).includes(`"${sym}"`));
    console.log(
      hit
        ? `  Match ${sym}: ${JSON.stringify(hit).slice(0, 400)}`
        : `  Kein Eintrag mit Symbol "${sym}" gefunden`,
    );
  }
}

console.log('\nMessung 1 fertig (Rohwerte absichtlich ungerundet; Verdikt in MEASUREMENTS.md).');
