// Messung 5 (plan.md §13.5): Pyth-Abdeckung über die Top ~40 Underlyings
// (nach Liquidität). Kein Feed => ehrlich "kein Referenzkurs" (plan.md §3.3).
import { topUnderlyings } from './logic.ts';
import { findFeeds, loadTagCache } from './lib.ts';

const TOP_N = 40;

const cache = await loadTagCache();
const tops = topUnderlyings(cache.tokens, TOP_N);
console.log(`Top ${tops.length} Underlyings nach max. Token-Liquidität (Suffix-Regel x/on)`);

const feeds = await findFeeds(tops.map((t) => t.ticker)); // sequenziell, 1 Call/Ticker

const rows: Record<string, string>[] = [];
let covered = 0;
const missing: string[] = [];
const errors: string[] = [];
for (const t of tops) {
  const lookup = feeds.get(t.ticker);
  if (lookup?.feed) {
    covered++;
    rows.push({ ticker: t.ticker, liqUsd: Math.round(t.liquidity).toString(), feed: lookup.feed.symbol, feedId: lookup.feed.feedId.slice(0, 16) + '…' });
  } else if (lookup?.error) {
    errors.push(`${t.ticker}: ${lookup.error}`);
    rows.push({ ticker: t.ticker, liqUsd: Math.round(t.liquidity).toString(), feed: `FEHLER: ${lookup.error.slice(0, 80)}`, feedId: '—' });
  } else {
    missing.push(t.ticker);
    rows.push({ ticker: t.ticker, liqUsd: Math.round(t.liquidity).toString(), feed: 'KEIN exakter base-Match', feedId: '—' });
  }
}
console.table(rows);

console.log(`Abdeckung: ${covered}/${tops.length} (${((covered / tops.length) * 100).toFixed(0)} %)`);
console.log(`Ohne Pyth-Feed (=> "kein Referenzkurs", NIE ersetzen): ${missing.length ? missing.join(', ') : 'keine'}`);
if (errors.length) console.log(`HTTP-/Suchfehler (wörtlich):\n  ${errors.join('\n  ')}`);
