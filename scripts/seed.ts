// Handgepflegter Risiko-Layer (plan.md §10): "Nicht 600 Recherchen, sondern
// sechs." Nur belegte Fakten aus plan.md; alles Unbelegte bleibt NULL und
// wird in der Admin-Sichtung nachgepflegt (reviewed_at setzen!).
import { createDb } from '@ssc/shared/db/client';
import { issuer } from '@ssc/shared/db/schema';

const issuers: (typeof issuer.$inferInsert)[] = [
  {
    slug: 'backed',
    name: 'xStocks (Backed)',
    legalEntity: 'Backed Assets (JE) Limited',
    domicile: 'Jersey',
    instrumentType: 'Schuldverschreibung',
    symbolSuffix: 'x',
    redeemable: true,
    redeemRequiresKyc: true,
    redeemMinSizeUsd: '5000', // direkt beim Emittenten; Sekundärmarkt ohne Minimum
    mintRequiresKyc: true,
    primaryPricePublic: true,
    publicApiBase: 'https://api.backed.fi/api/v2/public',
    riskNotes: 'Multiplikatoren zusätzlich über öffentliche API verfügbar.',
  },
  {
    slug: 'ondo',
    name: 'Ondo Global Markets',
    symbolSuffix: 'on',
    redeemable: true,
    redeemRequiresKyc: true,
    primaryPricePublic: false,
    riskNotes:
      'Primärmarktpreis nicht öffentlich (API-Key nur für bestimmte Geschäftskunden, ' +
      'Anfrage abgelehnt — plan.md Entscheidung #6). Token nicht 1:1 mit der Aktie: ' +
      'Multiplikator on-chain dokumentiert. Rechtsstruktur-Details nachpflegen.',
  },
  {
    slug: 'backpack',
    name: 'Backpack',
    instrumentType: 'Broker-Dealer-Verwahrung',
    primaryPricePublic: false,
    riskNotes:
      'Kleiner Katalog (11 Token, gemessen). Pre-IPO (SPCX): echte Aktien beim ' +
      'Broker-Dealer mit Einlösungsweg.',
  },
  {
    slug: 'prestocks',
    name: 'PreStocks',
    instrumentType: 'SPV-Anteil',
    primaryPricePublic: false,
    riskNotes:
      'Dokumentierter Vorfall: SPV-Übertragungen von Unternehmen öffentlich für ' +
      'nichtig erklärt (u.a. SpaceX) — Kurssturz 34–40 %. Streitstand gehört ' +
      'sichtbar auf die Pre-IPO-Seite (plan.md §2).',
  },
  {
    slug: 'tessera',
    name: 'Tessera',
    primaryPricePublic: false,
    riskNotes: 'Pre-IPO-Anbieter (tSpaceX). Rechtsstruktur verifizieren und nachpflegen.',
  },
  {
    slug: 'shift',
    name: 'Shift (Hebelprodukte)',
    primaryPricePublic: false,
    riskNotes:
      'Gehebelte Produkte (2x/3x Long/Short, 8 Token gemessen). Eigene Kategorie, ' +
      'NIE mit Spot vergleichen (plan.md §2).',
  },
];

const db = createDb();
for (const row of issuers) {
  await db.insert(issuer).values(row).onConflictDoNothing({ target: issuer.slug });
}
console.log(`seeded ${issuers.length} issuers (existing rows untouched)`);
