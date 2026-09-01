// Führt die fünf Woche-1-Messungen (plan.md §13) sequenziell aus.
// Jupiter Free-Tier = 1 RPS org-weit: insgesamt nur 2 Jupiter-Calls
// (1× Tag-Endpunkt beim ersten Cache-Fill, 1× /price/v3 in Messung 4).
// Fehlschläge werden wörtlich protokolliert, die übrigen Messungen laufen weiter.

export {}; // nur dynamische Imports — Datei explizit als Modul markieren

const failures: string[] = [];

const step = async (name: string, run: () => Promise<unknown>) => {
  console.log(`\n${'='.repeat(78)}\n== ${name}\n${'='.repeat(78)}`);
  try {
    await run();
  } catch (e) {
    console.error(`FEHLSCHLAG ${name}: ${String(e)}`);
    failures.push(`${name}: ${String(e)}`);
  }
};

await step('Messung 1 — Multiplikator-Decoder-Verifikation', () => import('./measure-1-multiplier.ts'));
await step('Messung 2 — usdPrice roh vs. skaliert', () => import('./measure-2-usdprice.ts'));
await step('Messung 3 — Normalisierungs-Beweis', () => import('./measure-3-normalization.ts'));
await step('Messung 4 — Tag-Endpunkt: Größe + Frische', () => import('./measure-4-tag-endpoint.ts'));
await step('Messung 5 — Pyth-Abdeckung', () => import('./measure-5-pyth-coverage.ts'));

console.log(`\n${'='.repeat(78)}`);
if (failures.length) {
  console.error(`FERTIG MIT FEHLSCHLÄGEN (${failures.length}):\n  ${failures.join('\n  ')}`);
  process.exitCode = 1;
} else {
  console.log('FERTIG: alle fünf Messungen gelaufen. Ergebnisse -> MEASUREMENTS.md');
}
