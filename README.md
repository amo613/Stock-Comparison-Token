# Solana Stock Comparison

Vergleichsplattform für tokenisierte Aktien auf Solana. Produktdefinition und
alle festen Entscheidungen: **`plan.md`** (einzige gültige Fassung).
Arbeitsregeln für Agents/Devs: **`CLAUDE.md`**. Messergebnisse Woche 1:
**`MEASUREMENTS.md`**.

## Aufbau (npm workspaces)

| Pfad | Dienst |
|---|---|
| `apps/worker` | BullMQ-Jobs: Basis-Sweep, Scheduler (Redis-Due-Queue), Pyth-Referenz, Quotes, Multiplikator, Discovery (3h), Rollups/Retention |
| `apps/ws-fanout` | WebSocket-Fan-out: Kanal pro Token, Viewer-Signal zurück an den Scheduler |
| `apps/web` | Next.js: API (`/api/*`, plan.md §12) + Frontend (UI folgt) |
| `packages/shared` | Drizzle-Schema, Preis-Mathematik, f64-Multiplikator-Decoder, Jupiter/Pyth/xStocks/RPC-Clients, Redis-Kontrakte |

## Setup

```bash
npm install
cp .env.example .env.local   # Werte eintragen (niemals committen)
npm run db:migrate           # Migrationen (drizzle/) gegen Neon
npm run db:seed              # 6 Emittenten (Risiko-Layer)
npx tsx scripts/db-check.ts  # Sanity-Check
```

Lokal braucht worker + ws-fanout ein laufendes Redis (`REDIS_URL`).

## Quality Gate

```bash
npm run check   # lint + typecheck + test + build — muss vor jedem Merge grün sein
```

## Messungen (Woche 1, plan.md §13)

```bash
npm run measure              # alle fünf; einzeln: npx tsx scripts/measure/measure-1-multiplier.ts
```

**Kein Spread geht live, bevor Messung 2 + 3 bestanden sind** (usdPrice-Semantik
+ Normalisierungs-Beweis). Ergebnis steuert den config-Key `usdprice_is_scaled`.

## Referral (bewusst zurückgestellt)

`scripts/create-referral-token-accounts.ts` ist fertig, wird aber erst
ausgeführt, wenn SOL für die Rent aufgeladen ist — Gebühr bleibt bis zur
Messung in Woche 6 auf 0 (`config.jupiter_fee_bps`).
