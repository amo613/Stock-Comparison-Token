# Solana Stock Comparison — Projektregeln

Vergleichsplattform für tokenisierte Aktien auf Solana. **`plan.md` ist die
einzige gültige Fassung** — das Entscheidungsprotokoll (Abschnitt 0) ist
festgelegt und wird nicht neu verhandelt. Bei Abweichungsbedarf: zurückfragen,
nie eigenmächtig umbauen. Datenmodell: `schema.sql`.

## Arbeitsweise — IMMER, ohne Ausnahme

Alles nach **Karpathy-Prinzip** und **Ponytail-Prinzip** (Skills in
`~/.claude/skills/`), dazu Clean Code und YAGNI:

1. **Think before coding** — Annahmen explizit nennen, bei Unklarheit fragen,
   Tradeoffs offenlegen. Nie still eine Interpretation wählen.
2. **Ponytail-Leiter** — braucht es das überhaupt (YAGNI)? → existiert es
   schon im Codebase? → stdlib? → Plattform-Feature/DB-Constraint? →
   installierte Dependency? → eine Zeile? → erst dann minimaler eigener Code.
3. **Surgical changes** — nur anfassen, was die Aufgabe verlangt. Kein
   Drive-by-Refactoring, Stil des Umfelds übernehmen. Jede geänderte Zeile
   muss auf den Auftrag zurückführbar sein.
4. **Keine spekulativen Abstraktionen** — kein Interface mit einer
   Implementierung, keine Konfigurierbarkeit ohne Auftrag, kein Scaffolding
   "für später".
5. **Verifizierbare Ziele** — jede Aufgabe bekommt ein Erfolgskriterium, das
   sich prüfen lässt. Nicht-triviale Logik hinterlässt EINEN kleinen
   lauffähigen Check. Bewusste Abkürzungen mit bekannter Decke bekommen einen
   `ponytail:`-Kommentar (Decke + Upgrade-Pfad).
6. **Bugfix = Root Cause** — vor dem Fix alle Aufrufer lesen; einmal an der
   gemeinsamen Stelle fixen, nicht Symptom im gemeldeten Pfad.

## Technische Leitplanken (aus plan.md, teuer wenn vergessen)

- **Multiplikator** (Token-2022 Scaled-UI) ist IEEE-754 **f64 little-endian**
  — als double dekodieren, NICHT u64. Pending-Wert + Wirksamkeitszeitpunkt
  immer mitlesen.
- Intern wird IMMER mit **rohen Preisen** gerechnet; skaliert wird nur an der
  Oberfläche (`skaliert = roh / multiplikator`, `fair = pyth × multiplikator`).
- **Pyth stale ⇒ kein Spread** (NULL, nie 0), Chart grau. Kein Pyth-Feed ⇒
  "kein Referenzkurs", nichts still ersetzen.
- **Kein Spread live**, bevor der Woche-1-Normalisierungsbeweis bestanden ist.
- Kein Geyser, kein Pool-Decoding, kein permanenter Helius-WebSocket, keine
  Tiers (Redis-Due-Queue mit Score), `JUPITER_FEE_BPS=0` bis Messung Woche 6.
- **Datenbank = TimescaleDB als eigener Railway-Dienst `timescale` (seit
  04.09.2026, Image `timescale/timescaledb:2.29.2-pg17-oss`; Neon hatte das
  Transfer-Limit des Free-Plans gerissen und ALLE Verbindungen gesperrt, die
  Daten sind verloren — Entscheidung Armin: Schema neu, ohne Daten)**: nur
  Apache-2-Timescale — keine Compression, keine Continuous Aggregates, kein
  `add_retention_policy`. Rollups + Retention als BullMQ-Jobs. Client =
  node-postgres-Pool über `DATABASE_URL`; Dienste über das private Railway-Netz
  (kein Egress), lokal/Migrationen über den TCP-Proxy. Runbook: DEPLOY.md
  „Datenbank auf Railway".
- Jupiter-Rate-Limits gelten **pro Organisation** — mehrere Keys bringen nichts.

**Gemessen am 31.08.2026 (MEASUREMENTS.md — geht vor Annahmen in plan.md §4):**
- Jupiters `usdPrice` ist **bereits skaliert** ⇒ `roh = usdPrice × multiplikator`
  (config `usdprice_is_scaled = 1`; Umrechnung NUR über `normalizeUsdPrice`).
- Tag-Endpunkt: `query=stocks` ist nicht whitelisted (Fehler-Body mit HTTP
  200!) — der Client geht über `query=verified` + Tag-Filter. Preise dort
  median ~99 s alt ⇒ Tag-Call NUR für Metadaten, Preise über `/price/v3`.
- Pyth: Hermes-Preisrouten brauchen `PYTH_API_KEY` (Bearer) — der freie Key
  authentifiziert, hat aber **kein Equity-Entitlement** (US-Equities seit
  31.07.2026 nur in Pyth Pro). **Lösung (Messung 6): On-Chain-Push-Oracle**
  via Helius — 16 Hot-Core-Feeds werden live gepusht (Shard 1); Programm
  `pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT`, PDA `[shard u16 LE, feed_id]`,
  Decoder in `shared/solana/pyth-onchain.ts`. Hermes-First mit lautem
  Fallback im pyth-Job; Rest ehrlich ohne Referenz ⇒ kein Spread.
- xStocks-API ist umgezogen: **`https://api.xstocks.fi/api/v2/public`**
  (`/assets` paginiert via `?page=N`, `/proof-of-reserves`, `/oracles`);
  api.backed.fi ist komplett 404. Kein öffentlicher Preis ⇒ issuer_price leer.
- ScaledUiAmount = TLV-Typ 25, Länge 56 — on-chain bestätigt (AAPLx/AAPLon).

## Konventionen (aus Armins anderen Projekten übernommen)

- TypeScript **strict**, nie abschwächen. **Zod an allen Trust-Boundaries**
  (API-Input, externe API-Responses), nicht tiefer im Code.
- Keine stillen Fallbacks; `null` statt erfundener Werte (deckt sich mit
  plan.md: kein Referenzkurs ⇒ NULL, nie heimlich ersetzen).
- Preise/Beträge: `numeric`-Strings bzw. BigInt-Disziplin, nie Float im
  Rechenpfad.
- npm mit committetem package-lock (nie yarn/pnpm). Quality-Gate-Script
  `npm run check` = lint + typecheck + test + build.
- Secrets nur serverseitig aus Env, nie `NEXT_PUBLIC_`, `.env.example` ohne
  Werte. Railway-Config als Code (`railway.json`).
- Fehler: eigene Error-Klasse mit `statusCode` statt String-Matching auf
  `error.message` (Lehre aus dem Testing-Projekt).
- Commits/Pushes nur nach expliziter Freigabe durch Armin. Conventional
  Commits mit Scope (`feat(worker): …`).
- **UI-Sprache Englisch** (Entscheidung 02.09.2026): alle Routen, Microcopy
  und API-Fehlertexte englisch, Zahlen/Daten en-US über `apps/web/lib/fmt.ts`.
  Code-Kommentare, Logs und Planungsdokumente bleiben deutsch.

## Architektur (entschieden 31.08.2026)

**Monorepo (npm workspaces), Feature-Ordner statt Layer-Schichten, Drizzle**
(kein Controller-Layer — dünne Route-Handler mit Zod, Logik in den
Feature-Modulen):

```
apps/
  web/                Next.js App Router: Frontend + API aus plan.md §12
    app/api/…         dünne Route-Handler (Next erzwingt Datei-Routing)
    features/         UI + Logik je Domäne: underlying/ token/ swap/ admin/
  worker/src/         Feature-Ordner = Job-Domänen:
    pricing/          sweep.job, scheduler.job (Due-Queue), quotes.job
    multiplier/       multiplier.job, decoder (f64 LE!)
    discovery/        discovery.job, classify, Hysterese
    maintenance/      rollup.job, retention.job (drop_chunks)
  ws-fanout/src/      klein: index.ts (Redis-Sub → WS, Viewer-Rückkanal)
packages/shared/src/
  db/                 schema.ts (Drizzle, einzige Schema-Quelle) + queries/
  clients/            jupiter.ts, pyth.ts, xstocks.ts, rpc.ts
```

- Drizzle statt Prisma/Kysely: plan.md verlangt „kein schwerer ORM";
  Hypertables/Rollups/Retention sind Hand-SQL (drizzle `sql`-Template);
  initiale Migration = `schema.sql`.
- TypeScript durchgehend; Neon Postgres (timescaledb) + Redis; Deployment
  Railway, ein Root-Directory pro Dienst.

## Perps (ab 02.09.2026)

**`PERP-CONCEPT.md` ist der verbindliche Bauplan für alles Perp-bezogene**
(Entscheidungsprotokoll P/K/E vorneweg — nicht neu verhandeln; E1: M1 =
24/5 mit Sa/So zu, M2/M3 = 24/7; E2: Positionen laufen unangetastet weiter,
kein Zwangs-Deleverage; E3: **Privy ersetzt Clerk** — Login + embedded
Solana-Wallet in einem Provider, Private Key nur im Privy-Export-Modal, Server
prüft `privy-id-token` mit jose+JWKS, Wallet-Schritt wird ZUERST gebaut und
getestet — Kapitel 4 B.1/B.3). Marktlage/Begründungen: `PERPS-RESEARCH.md`.
**Armins Entscheidung 02.09.2026 (endgültig, NICHT mehr nachfragen): das
Anchor-Programm startet sofort im Monorepo (`programs/perp`)**, es wird
durchgehend gebaut (Durchgang 1 Off-Chain-Fundament: Devnet-Banner, eigener
Test-USDC-Mint + Faucet 10k/Klick, einmalig 0,25 SOL je Wallet, Signier-
Roundtrip; Durchgang 2 Programm + Publisher; Durchgang 3 Handeln). Kein
Server-Fee-Payer (E4). Jeder Durchgang hinterlässt Tests (E6). Kontrakte:
`shared/redis.ts` (perpChannel/PerpIndexMessage/PERP_QUALITY),
`shared/db/schema.ts` (perp_market, perp_index_point).

**Stand 02.09.2026 — Durchgang 1 + 2 gebaut:** Programm `programs/perp`
(Anchor 1.1.2 + Agave 3.1.10 via avm, Program ID
`AnAtru5XHKkauLQj2zgFxX9X26UK8wgFtj3eX1g7DQR1`, 16 Instruktionen, Settlement
folgt in Durchgang 3). **`DEPLOY.md` ist das Runbook** (Build, LiteSVM-Tests,
resumable Deploy, Bootstrap). Regeln, die teuer waren: unter `programs/` liegt
NUR `perp/` (Anchor hält jedes Verzeichnis dort für ein Programm ⇒ Tests in
`tests/perp/`, `npm run test:program`); IDL/Typen nach jedem Build mit
`npm run perp:sync-idl` nach `packages/shared/src/perp/` (einzige Client-Quelle:
`perp/program.ts` PDAs/Enums/`createPerpProgram`, `perp/params.ts` Kapitel-3-
Parameter, `perp/session.ts`); Anchor 1.x-API: `Context<'info, T>`,
`CpiContext::new(pubkey, …)`, Glob-Re-Exports Pflicht, Ix mit vielen `init`-
Token-Accounts boxen. Publisher = LoopDef `apps/worker/src/oracle/`
(Planung rein in `plan.ts`: Band-Treppe 90 %, seq = Chain+1, Heartbeat 30 s nur
in Handelssessions, nie alte Engine-Daten; Send skipPreflight/maxRetries 0 +
Status-Polling). Bootstrap `scripts/perp-bootstrap.ts [--activate]`, Smoke
`scripts/run-publisher-once.ts`, Faucet-Ops `scripts/run-faucet-once.ts`.
Bestätigungen IMMER per Polling (`shared/solana/confirm.ts`), nie `.rpc()`.

**Stand 03.09.2026 — Durchgang 3 gebaut:** `shared/perp/math.ts` spiegelt die
Programm-Formeln in bigint (Tests gegen dieselben Handzahlen wie die LiteSVM-
Suite — Panel und Chain dürfen nie auseinanderlaufen), `shared/perp/state.ts`
= On-Chain-DTOs. Web: `features/perp/chain.ts` (nur Server: lesen + unsignierte
Tx bauen), `POST /api/perp/tx` (diskriminierte Union, e6-Strings), `GET
/api/perp/state|positions`, Signieren über `privyService.signTransaction`
(kein Privy-Hook in Seiten), Trade-Panel auf der Asset-Seite, `/positions`,
`/vault`. **Client-Komponenten importieren NUR `shared/perp/constants`** —
`perp/program` zieht @anchor-lang/core (ohne `exports`-Map: Webpack = ESM-Build
ohne Default/`Wallet`, Node = CJS) und bleibt Server-Code
(`serverExternalPackages`). Worker: `perp/keeper.loop.ts`. Programm: Kapitel-3-Regeln (Skew-Cap
aus Padding, `0` = aus; Vorsichtsmodus; Fee-Floors) + Settlement-Ixs; nach
IDL-Änderungen `npm run perp:sync-idl` UND `scripts/perp-bootstrap.ts
--update-params`. Ohne LP-Kapital lehnt das Programm jeden Open ab (OI-Cap 0):
Devnet-Vault seeden mit `scripts/perp-seed-vault.ts`.

**Stand 03.09.2026 — Durchgang 3 vollständig (Slot 492520136):** M2-Panel an der
Spread-Zelle (`wrapper-table.tsx` → `TradePanel variant="inline"`, Deep-Link
`?convergence=<symbol>`, M2 immer in bp), Historie `perp_fill` aus Programm-Events
(`shared/perp/fills.ts`; Event-Parser braucht die camelCase-IDL wie der
Program-Client — `parsePerpEvents` in `perp/program.ts`), Vault-Snapshots
(`perp_vault_snapshot`, Loop 5 min) + NAV-Chart + 7d-APR NUR aus LP-Fees
(`features/perp/vault-stats.ts`), Earnings-Override (Programm `set_leverage_override`
nur Oracle-Authority, nur senkend; Worker `perp/earnings.loop.ts` mit Finnhub-Kalender,
Fenster T−1 15:00 ET → T+1 10:00 ET = 3×), `/methodology/<markt>`, Übersichts-Marker.
Regeln: Margin-Helfer (`initialMarginRequired`, `maxLeverageX10`, `checkOpen`)
brauchen `nowSec` (Override-Ablauf); Panel-Größe über `sizeForLeverage` (am Cap hält
die naive Größe die Margin nie); Caps vorab über `checkCaps` (Spiegel von
`vault.rs`). Fill-Nachlese: Worker-Loop `perp-fills` liest die Signaturen des
Collateral-Vaults (nur Trades bewegen ihn) und trägt Fehlendes nach — Web/Keeper
schreiben Fills nur „best effort". Positionslisten IMMER über `listAllPerpMarkets`
(pausierte/Settlement-Märkte dürfen keine Position verschwinden lassen). Alle Loops
nutzen `apps/worker/src/sleep.ts`. Migrationen: `db:generate` → Datei + Journal-Tag
umbenennen → `db:migrate`. **Treasury NIE das USDC-ATA eines handelnden Wallets**
(Armins Solflare = Payer-Key ⇒ `trader_usdc == treasury_usdc` ⇒ Anchor 2040; seit
03.09. ATA des Config-PDA `GQ3taWXF…`). **SpaceX ist börsennotiert (IPO 12.06.2026,
NASDAQ: SPCX)**: M1-Markt 7 + M2-Markt 14 (SPCXx), Composite-Markt 21 = `SPCX-COMPOSITE`
pausiert; Classifier kennt keine SPCX-Sonderregel mehr. Drift-Halt öffnet per Loop
`perp-reopen` nach 15 min stabilem Index (DB-Status = Operator-Absicht). Offen:
Wallet-Login-Umbau (Kap. 4 Frage 11, Armin: später), SL/TP (v1.1), Orderbuch-Frage.

## Umgebung

- `.env.local`: `JUPITER_API_KEY`, `DATABASE_URL` (Railway-TCP-Proxy), `JUPITER_REFERRAL_ACCOUNT`,
  `HELIUS_RPC_URL`, `PYTH_API_KEY`, `FINNHUB_API_KEY`, Privy
  (`NEXT_PUBLIC_PRIVY_APP_ID`, `NEXT_PUBLIC_PRIVY_CLIENT_ID` — für den
  Browser bestimmt, Schutz = Allowed Origins; `PRIVY_APP_SECRET` nur Server),
  `SOLANA_PAYER_SECRET_KEY`/`_PUBKEY` (Devnet-Hot-Key — vor Mainnet
  rotieren). Der Neon-MCP-Server ist seit dem Umzug ohne Funktion.
- Produktion läuft auf Railway (worker, ws-fanout, web, Redis) aus
  `amo613/Stock-Comparison-Token` main; lokale Worker NICHT parallel starten
  (Jupiter-Org-Limit ⇒ 429).
- **Kein `next build` / `npm run check`, solange Armins Dev-Server dieses Repos
  läuft** (meist Port 3002; 3000/3001 gehören anderen Projekten). Beide teilen
  sich `apps/web/.next` — der Build zerschießt dem Dev-Server die Chunks
  („Cannot find module './vendor-chunks/…'", Seite ohne CSS). VOR JEDEM Build
  prüfen: `lsof -nP -iTCP -sTCP:LISTEN | grep node` + cwd des Prozesses. Zweimal
  passiert (02.09.2026).
