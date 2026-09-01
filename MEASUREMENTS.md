# MEASUREMENTS — Woche-1-Messungen (plan.md §13)

Ausgeführt am **31.08.2026, ~21:00–21:25 UTC** (Montag, US-Börse seit ~20:00 UTC zu)
gegen die echten APIs, nur lesend. Reproduktion: `npm run measure`
(= `npx tsx scripts/measure/run-all.ts`; einzelne Messungen:
`npx tsx scripts/measure/measure-<n>-*.ts`). Der Tag-Response wird einmalig
nach `scripts/measure/.cache/tag-response.json` geholt und von allen Skripten
wiederverwendet (Jupiter Free-Tier = 1 RPS org-weit) — für einen frischen Lauf
`.cache/` löschen.

---

## Vorab: drei API-Befunde, die plan.md §4 direkt betreffen

1. **Jupiter Tag-Endpunkt kennt den Tag `stocks` nicht.**
   `GET /tokens/v2/tag?query=stocks` → HTTP 200 mit Body
   `{"status":400,"message":"Invalid tag provided."}` (auch `equities`,
   `xstocks`, `rwa`; `lst` funktioniert → Whitelist). Die Token TRAGEN den Tag
   `stocks` aber (Search-Endpunkt zeigt ihn). **Funktionierender Ein-Call-Weg:**
   `GET /tokens/v2/tag?query=verified` (3165 Token, 4,53 MB) + Client-Filter
   `tags ∋ 'stocks'` → **exakt 1190 Token** (xstocks 718, ondo 442, backpack 8,
   prestocks 7, tessera 3, shift 8, pre-ipo 1; alle token-2022). Die
   Emittenten-Tags aus plan.md existieren also und decken auch Pre-IPO ab.
2. **Pyth Hermes verlangt seit 26.08.2026 einen API-Key.** ALLE Preis-Routen
   (`/v2/updates/price/latest`, `/stream`, `/api/latest_price_feeds`,
   benchmarks) → **HTTP 401 "unauthorized"**, für Equity- UND Crypto-Feeds.
   Nur die Feed-**Suche** `/v2/price_feeds` ist weiter keyless. plan.md §3.3/§4
   („Hermes ohne Key") stimmt nicht mehr. Messungen 2/3 nutzten deshalb
   **Yahoo Finance (Tagesschluss, keyless) als ausgewiesenen Stand-in** —
   explizit protokolliert, Quelle steht an jedem Wert und im Verdikt.
3. **xStocks public API `/api/v2/public/products` → HTTP 404.** Ebenso 404:
   `/api/v2/public/products/all`, `/api/v1/products` (Bodies wörtlich im
   Messlog). Korrekter Pfad ungeklärt; der Multiplikator-Gegencheck über die
   xStocks-API entfiel — der On-Chain-Weg (unten) reicht aber als Beweis.

---

## Messung 1 — Multiplikator-Decoder-Verifikation — BESTANDEN

**Methode:** je 2 xStocks- und Ondo-Mints (AAPLx, TSLAx, AAPLon, TSLAon) per
`getAccountInfo` + shared `decodeMint`; TLV-Liste, f64-vs-u64-Gegenprobe.

**Rohergebnisse (kompakt):**

| Token | owner | TLV-Extensions | multiplier | newMultiplier | effectiveTs |
|---|---|---|---|---|---|
| AAPLx | Token-2022 | 18/64, 12/32, 6/1, **25/56**, 26/33, 4/65, 14/64, 19/165 | 1.0026642075893797 | 1.0032690125398187 | 2026-08-08T00:30Z (vergangen) |
| TSLAx | Token-2022 | wie AAPLx | 1 | 1 | 0 |
| AAPLon | Token-2022 | **25/56**, 18/64, 26/33, 6/1, 4/65, 14/64, 19/171 | 1.003376073740221 | (= multiplier) | 2026-08-25T05:04Z (vergangen) |
| TSLAon | Token-2022 | wie AAPLon | 1 | 1 | 2026-08-25T05:04Z |

- **Extension-Typ-Konstante 25 mit Länge 56 BESTÄTIGT** — keine Korrektur nötig.
- **f64-LE-Beweis:** dieselben 8 Bytes als u64 LE gelesen ergeben z. B.
  4607194417324324176 (AAPLx) — absurd; als f64 plausibel 1.0027.
- Plausibilität ~1.0–1.5: alle vier JA.
- Pending-Mechanik real beobachtet: AAPLx trägt einen newMultiplier mit
  bereits verstrichenem Zeitpunkt → `currentMultiplier()` liefert korrekt den
  neuen Wert (1.00327).

**VERDIKT:** Decoder korrekt (f64 LE, Typ 25, Länge 56, pending inklusive).
**Konsequenz:** `shared/solana/multiplier.ts` unverändert übernehmen. Offener
Rest: xStocks-API-Pfad (Befund 3).

---

## Messung 2 — usdPrice roh vs. skaliert — VERDIKT: **SKALIERT**

**Methode:** Vollscan aller 1190 Mints (12 × `getMultipleAccounts` à 100) →
Multiplikator-Verteilung; testbar = `|mult−1| ≥ 0.02` und Preis > 0, sortiert
nach Liquidität (tote Pools tragen Vor-Split-Preisrelikte); Referenzkurs je
Underlying (Yahoo-Stand-in, s. o.); Log-Distanz-Verdikt
`usd/ref ≈ 1 ⇒ skaliert` vs. `usd/(ref·mult) ≈ 1 ⇒ roh`; gewertet nur
Token mit Liquidität ≥ 500 USD.

**Multiplikator-Verteilung (1190 Token):** kein ScaledUi 3 · exakt 1: 690 ·
(1, 1.01]: 349 · (1.01, 1.05]: 119 · (1.05, 1.2]: 8 · > 1.2: 17 · < 1: 4.
Große Multiplikatoren existieren: KLAC ≈ 10.02, NFLX = 10 (Split), PPLT = 10,
SPACEX/NOW/PALL/CVNA = 5, CRWD/IWF = 4, TQQQx = 2.009, **AZNx = 0.511** (< 1!).

**Einzelverdikte (liq ≥ 500):** 7 × scaled, 0 × raw, 2 × inconclusive
(UNH „kein klarer Sieger", IBM Abweichung > Einheiteneffekt). Eindeutigste
Belege:

| Token | usd | ref | mult | usd/ref | usd/(ref·mult) | Verdikt |
|---|---|---|---|---|---|---|
| NFLXx | 82.03 | 81.05 | 10.0 | **1.012** | 0.101 | scaled |
| TQQQx | 71.97 | 71.92 | 2.009 | **1.0007** | 0.498 | scaled |
| AZNx | 163.75 | 162.13 | 0.511 | **1.010** | 1.976 | scaled |
| STRCx (liq 134k) | 97.22 | 97.10 | 1.081 | **1.0012** | 0.926 | scaled |

**VERDIKT:** Jupiters `usdPrice` ist **bereits Scaled-UI-skaliert** (Preis pro
ui-Token = pro Aktie[nanteil nach Split]).
**Konsequenz:** config-Key **`usdprice_is_scaled` = 1** (Empfehlung — NICHT
automatisch geschrieben; `CONFIG_DEFAULTS` und der Seed stehen aktuell auf 0
und müssen beim Woche-2/3-Bau umgestellt werden). Intern gilt damit
`roh = usdPrice × mult` (`normalizeUsdPrice(usd, mult, true)`), Anzeige
„skaliert" = `usdPrice` direkt. Verdikt-Datei:
`scripts/measure/.cache/usdprice-verdict.json`.

---

## Messung 3 — Normalisierungs-Beweis — GEFÜHRT, mit überraschendem Ergebnis

**Methode:** die fünf §1-Abweichler (MRNA, INTC, LLY, MU, SNDK) je
xStocks/Ondo aus dem Tag-Cache; Multiplikatoren via RPC; beide Preise gemäß
Messung-2-Verdikt auf skalierte Basis; vorher/nachher + Vergleich gegen
Referenz (Yahoo-Stand-in).

**Rohergebnisse:**

| Ticker | usd x | usd on | mult x | mult on | roh Δ% | norm Δ% | ref | x vs ref % | on vs ref % |
|---|---|---|---|---|---|---|---|---|---|
| MRNA | 86.98 | 121.00 | 1.000000 | 1.000000 | **+39.1** | +39.1 | 140.34 | **−38.0** | −13.8 |
| INTC | 89.11 | 81.89 | 1.000000 | 1.000000 | −8.1 | −8.1 | 89.51 | **−0.45** | −8.5 |
| LLY | 1174.87 | 1156.48 | 1.005295 | 1.004408 | −1.6 | −1.6 | 1156.73 | +1.6 | **−0.02** |
| MU | 967.42 | 1023.37 | 1.000402 | 1.001121 | +5.8 | +5.8 | 958.73 | +0.9 | +6.7 |
| SNDK | 1342.41 | 1464.60 | 1.000000 | 1.000000 | +9.1 | +9.1 | 1566.70 | −14.3 | −6.5 |

Liquidität der Paare (Tag-Cache): MRNAx **$2** / MRNAon $733 · INTCx $13.608 /
INTCon $80 · LLYx $4.453 / LLYon $45 · MUx $334 / MUon $1.451 · SNDKx $341 /
SNDKon $102.

**VERDIKT:** Die §1.1-Hypothese („28 % MRNA = Einheiten-Unterschiede") ist
**widerlegt**: die Multiplikatoren dieser zehn Token liegen alle bei ≈ 1
(max 1.0053), und da `usdPrice` bereits skaliert ist, ist die Normalisierung
auf die skalierte Basis die Identität — die Abweichungen kollabieren nicht,
weil sie nie Einheiten-Artefakte waren. Sie sind **echte Marktabweichungen
toter/dünner Pools** und korrelieren sauber mit Liquidität: der jeweils
liquide Wrapper liegt nah an der Referenz (INTCx −0.45 %, LLYon −0.02 %,
MUx +0.9 %), der tote läuft weg (MRNAx mit $2 Liquidität: −38 %).
Die Normalisierungs-KETTE (Decoder + Semantik) ist zugleich über Messung 2
verifiziert (NFLX mult 10, TQQQ mult 2, AZN mult 0.51).

**Konsequenz:** Das §3.4-Gate ist inhaltlich bestanden (Semantik gemessen,
Decoder bewiesen, Restabweichung erklärt). ABER: Spread-Anzeige nur mit
Liquiditäts-/Ampel-Kontext daneben — ein „−38 %-Spread" auf einem $2-Pool ist
kein Arbitrage-Signal, sondern ein toter Preis. Genau dafür sind
Handelbarkeits-Ampel und ausführbare Quotes da.

---

## Messung 4 — Tag-Endpunkt: Größe + Frische — VORBEHALT BESTÄTIGT

**Methode:** Payload/Zähler aus dem einmaligen Fetch; `updatedAt`-Alter
relativ zum Fetch-Zeitpunkt; EIN `/price/v3`-Call mit den 10 aktivsten Mints,
Vergleich usdPrice/blockId (Zeitversatz Δt zwischen den Calls eingerechnet
über blockId-Delta × ~0,4 s/Slot).

**Rohergebnisse:**
- Payload (verified-Umweg, s. Befund 1): **4.754.222 Bytes ≈ 4,53 MB**
  dekomprimiert (kein Content-Length-Header; Drahtgröße mit gzip unbekannt);
  nur-stocks-Anteil re-serialisiert ≈ 1,10 MB.
- `updatedAt`-Alter (n = 1190, keines fehlt): **min 6,1 s · median 99 s ·
  max 31,5 h**. Buckets: ≤10 s: 10 · ≤30 s: 24 · ≤60 s: 7 · ≤5 min: 1118 ·
  >5 min: 31.
- `/price/v3`-Gegenprobe (10 aktivste, u. a. NVDAx, SPYx, CRCLx): Preis-Δ
  meist < 0,35 % über ~21 min Abstand (Ausreißer SPCXx −1,26 %, in einem
  früheren Lauf SPYx −1,69 % — Bewegung nach Börsenschluss auf Solana);
  implizite Tag-Latenz aus blockId-Delta grob **2–8 min** (verrauscht durch
  Slot-Zeit-Annahme).
- Nebenbefund Aktivität: unter den 10 aktivsten sind 5 Pre-IPO-Token
  (tOpenAI, tSpaceX, ANTHROPIC, tKalshi, SPCX) — bestätigt §2 („wertvollste
  Vergleichsseite").

**VERDIKT:** Der Tag-Endpunkt ist als 30-s-PREIS-Quelle ungeeignet: Preise
sind dort im Median ~1,5–5 min alt (plan.md-§6-Vorbehalt bestätigt), und der
verified-Umweg kostet 4,5 MB je Call (~13 GB/Tag bei 30-s-Takt).
**Konsequenz:** Rollen trennen — Tag-Call (verified + Filter) alle paar
Minuten für Registry/Metadaten/Aktivität/Discovery; **Preise über
`/price/v3` in 24 Batches** (plan.md §6-Fallback, bei 1 RPS budgetierbar).
Scheduler-Architektur (Due-Queue) bleibt unverändert sinnvoll.

---

## Messung 5 — Pyth-Abdeckung — 39/40 (98 %)

**Methode:** Top 40 Underlyings nach max. Token-Liquidität (Suffix-Regel
x/on), je Ticker Hermes-Feed-Suche (keyless), **exakter** base-Match
(abgeleitet aus `attributes.symbol`, da `attributes.base` nicht existiert;
Klassen-Notation normalisiert: Jupiter „BRK.B" = Pyth „BRK-B").

**Ergebnis:** **39/40 abgedeckt (98 %)**. Ohne Feed: **DFDV** (DeFi
Development Corp) → ehrlich „kein Referenzkurs", nichts ersetzen. Abgedeckt
sind u. a. alle Prominenten (CRCL, SPY, QQQ, NVDA, TSLA, MSTR, AAPL, …), ETFs
(GLD, SLV, COPX), STRC — und sogar SPCX hat einen Equity-Feed.
Stolperstein dokumentiert: die Hermes-SUCHE findet „BRK.B" nur als „BRK-B";
Preisabruf selbst braucht den API-Key (Befund 2).

**Konsequenz:** Pyth-Abdeckung ist kein Engpass. „Kein Referenzkurs"-Pfad
(NULL, kein Spread) wie geplant für DFDV & Co.

---

## Umsetzungsstand (31.08.2026, gleicher Tag)

| # | Konsequenz | Status |
|---|---|---|
| 1 | Jupiter-Client auf `query=verified` + Filter, Fehler-Body-Erkennung | ✅ umgesetzt (`shared/clients/jupiter.ts` + Tests) |
| 2 | Pyth: Bearer-Header (`PYTH_API_KEY` in env), base aus `attributes.symbol`, Punkt→Bindestrich | ✅ umgesetzt — Key liegt seit 31.08. abends in `.env.local` und **authentifiziert korrekt** (Bearer). ABER: Antwort auf Equity-Feeds = `Not entitled … asset type 'equity'`; auch die xStocks-Token-Feeds (asset type 'crypto') sind nicht im Grant. Der freie Key deckt nur Core-Crypto ab (BTC-Feed liefert). **US-Equities sind seit 31.07.2026 Pyth Pro** (Pläne ab 500 $/Monat, US-Equities-Paket 5.000 $/Monat). Entscheidung nötig — Optionen siehe Abschnitt unten. Bis dahin läuft alles fail-safe: Referenz stale ⇒ kein Spread. |
| 3 | xStocks-Pfad klären | ✅ GEKLÄRT (31.08. abends): API ist nach **`https://api.xstocks.fi/api/v2/public`** umgezogen (api.backed.fi komplett 404). `/assets` (paginiert, `?page=N`, 100/Seite, 724 Assets) liefert Symbol, beide ISINs, `isTradingHalted`, Solana-Mint; `/proof-of-reserves` und `/oracles` (Pyth-hermesIds je Token) sind ebenfalls öffentlich. KEIN öffentlicher Preis mehr ⇒ `issuer_price` bleibt leer (ehrlich). Client umgebaut, 619 Underlyings mit ISIN backfilled. |
| 4 | `usdprice_is_scaled = 1` | ✅ CONFIG_DEFAULTS + Migration-Seed + **live in Neon gesetzt** |
| 5 | Rollentrennung Tag/Preise | ✅ Sweep schreibt nur noch Metadaten/Aktivität (`upsertTokenActivity`); alle Preise, price_points und Publishes kommen vom Scheduler über `/price/v3` |
| 6 | Spread nur mit Liquiditäts-/Ampel-Kontext | ✅ API liefert beides zusammen; Anzeige-Regel fürs Frontend vorgemerkt |
| 7 | Emittenten-Tags primär | ✅ Discovery matcht Tags zuerst, Suffix nur Fallback |

## Messung 6 — On-Chain-Pyth (Option A) — BESTANDEN und INTEGRIERT (01.09.2026)

**Methode:** `scripts/measure/measure-6-onchain-pyth.ts` (+ `-6b-shard-scan.ts`).
Push-Oracle-PDA verifiziert gegen dokumentierte SOL/USD-Adresse (`7UVimf…jLiE`):
Programm `pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT`, Seeds
`[shard u16 LE, feed_id]`. PriceUpdateV2-Decoder (Anchor-Layout, variabler
Verification-Level-Byte!) in `shared/solana/pyth-onchain.ts`. Vollscan aller
719 Feed-IDs über Shards 0–3 via Helius.

**Ergebnis:**
- **16 Underlyings werden LIVE on-chain gepusht** (Alter ~0 min, auch
  nachbörslich; 15 auf Shard 1, GLXY auf Shard 0): AAPL, NVDA, MSFT, AMZN,
  META, GOOGL, TSLA, SPY, QQQ, MSTR, AMD, MU, INTC, SNDK, CRWV, GLXY —
  praktisch der „heiße Kern" aus plan.md §1.
- 23 weitere haben Konten, die seit ~14–117 Tagen eingeschlafen sind
  (HOOD, COIN, GLD, GME …); 680 haben keine Konten auf Shards 0–3.
- BTC-Kontrollfeed: frisch auf Shard 0 und 1 → Methode validiert.
- Keine öffentliche Dritt-Hermes-Instanz erreichbar (Triton/P2P/extrnode/
  Liquify-Hosts geprobt: keine DNS-Auflösung unter den naheliegenden Namen).

**Integration (umgesetzt):** `apps/worker/src/pricing/pyth-onchain-source.ts` —
Auflösung Feed→Konto (Shard 1, dann 0; 1 h gecacht), danach ~1
`getMultipleAccounts`-Call pro 10-s-Tick (Helius-Free-Budget unkritisch).
`pyth.job` versucht weiter Hermes zuerst (übernimmt automatisch, falls je ein
Equity-Entitlement kommt), wechselt bei 401/403 LAUT auf On-Chain (10-min-
Sperre), Rest bleibt ehrlich ohne Referenz.

**Live-Verifikation (01.09., ~00:40 UTC, Overnight-Session):** 63
reference_price-Zeilen, alle live; echte Spreads: AAPLx +1 bps, SPYx −1,
NVDAx −6, MSTRx −13/MSTRon −17, GOOGLx −64 vs. GOOGLon +71 (echter
135-bps-Cross-Wrapper-Spread), SNDKon −567 bps (dünner Pool — deckt sich mit
Messung 3). `fair = ref × mult` sichtbar korrekt (AAPLx: 317.07 × 1.00327 =
318.10).

## Referenzkurs-Problem (Stand 31.08.2026 abends) — GELÖST für den heißen Kern via Messung 6; Optionen unten bleiben für volle Abdeckung relevant

Pyth hat US-Equity-Feeds zum **31.07.2026 in Pyth Pro** verschoben; der freie
API-Key authentifiziert, hat aber kein Equity-Grant („Not entitled … asset
type 'equity'"). Damit ist die plan.md-§3.3-Annahme „Pyth kostenlos" tot.
Optionen (Entscheidung Auftraggeber, plan.md-Regel: zurückfragen statt umbauen):

- **A (empfohlen, erst messen):** Pyth **on-chain** über Solana-RPC lesen —
  plan.md §3.3 nennt den nativen Weg selbst („Feed-Konten programmatisch aus
  Feed-ID ableitbar"). Kostenlos über Helius. Zu messen: werden die
  Equity-Price-Accounts on-chain regelmäßig aktualisiert (Pull-Oracle —
  Lending-Protokolle mit xStocks-Collateral posten vermutlich laufend)?
  xStocks `/oracles` liefert je Token sogar hermesId + pythLazerId +
  Verifier-Contract als Einstieg.
- **B:** Pyth Pro zahlen (ab 500 $/Monat; US-Equities-Paket 5.000 $/Monat) —
  für die aktuelle Phase unverhältnismäßig.
- **C:** anderer Referenz-Provider (delayed, Free-Tier, z. B. 15-min-Daten) —
  funktioniert mit der Stale-Ehrlichkeit, degradiert aber den „fairen Wert".

Bis zur Entscheidung: System läuft korrekt fail-safe (Referenz stale ⇒
fair_value/spread NULL, Chart grau) — im E2E-Smoke-Test live bestätigt.

## Konsequenzen-Sammelliste für den Code (Woche 2+)

1. `packages/shared/src/clients/jupiter.ts` — `getTaggedTokens('stocks')`
   liefert einen Fehler-Body mit HTTP 200: auf `query=verified` +
   Client-Filter `tags ∋ 'stocks'` umstellen UND Nicht-Array-Antworten als
   Fehler behandeln.
2. `packages/shared/src/clients/pyth.ts` — (a) `getLatestPrices` braucht
   `Authorization: Bearer <PYTH_API_KEY>`; Key besorgen, `env.ts` erweitern;
   (b) `searchEquityFeeds` mappt `attributes.base`, das Feld existiert nicht —
   base aus `attributes.symbol` ableiten; (c) Suche mit Punkt→Bindestrich-
   Retry für Klassen-Aktien.
3. `packages/shared/src/clients/xstocks.ts` — `/products` ist 404; korrekten
   Pfad klären, bis dahin keine ISIN-Anreicherung.
4. Config: `usdprice_is_scaled = 1` setzen (Seed/`CONFIG_DEFAULTS` stehen auf 0).
5. Preis-Pipeline: Preise via `/price/v3`-Batches, Tag-Call nur noch für
   Metadaten/Discovery (Messung 4).
6. Spread nie ohne Liquiditäts-/Ampel-Kontext anzeigen (Messung 3).
7. Discovery: Emittenten-Tags decken auch backpack/prestocks/tessera/shift/
   pre-ipo ab — Suffix-Regel wird wirklich nur Fallback.

## Messung 7 — Switchboard (Option B) — DURCHGEFALLEN (01.09.2026, ~07:00–08:10 UTC)

**Frage:** Liefert Switchboard (das zweite große Solana-Oracle) kostenlose
On-Chain-Referenzkurse für US-Aktien — insbesondere den Long Tail, den Pyth
nur noch in Pyth Pro hergibt (PLTR, HOOD, COIN, GLD, LLY, XOM, KO, PEP,
AVGO, CRWD, UNH)?

**Methode:** `scripts/measure/measure-7-switchboard.ts` (nur lesend, Helius).
Es gibt KEINE Feed-Registry: die Crossbar-API
(`https://crossbar.switchboard.xyz`) hat nur Fetch/Simulate/Update-Routen
(kein List/Search), der Explorer (ondemand.switchboard.xyz) ist eine App ohne
dokumentierte List-API. Discovery daher als **`getProgramAccounts`-Vollscan
aller drei Switchboard-Programme** (Layouts aus dem Rust-SDK
`switchboard-xyz/solana-sdk`, Werte i128 mit Skala 1e18):

| Programm | Konten | davon <24 h aktualisiert |
|---|---|---|
| On-Demand-Pull-Feeds `SBondMDrcV3K4kxZR1HNVT7osZxAHVHgYXL5Ze1oMUv` (PullFeedAccountData, 3208 B, Name+Timestamp+Result on-chain) | 1558 | **68** — ausschließlich Crypto/LST/Memecoins |
| Neues Quote-Programm `orac1eFjzWL5R3RbbdMV68K9H6TaCVVcL6LjvQQWAbz` (Disc. „SBOracle", ed25519-Blob mit Feed-ID+Wert+Slot; Namen via Crossbar `/v2/fetch/{feed_id}` aufgelöst) | 2004 (1796 Feed-IDs) | **84** — Surge-Streams BTC/ETH/SOL/USDC, PAXG, cbBTC + Memecoins |
| Legacy V2 `SW1TCH7qEPTdLsDHRgPuMQjbQxKdH2aBStViMFnt64f` (AggregatorAccountData) | 1772 | Equity-Kandidaten alle tot (s. u.) |

Kontrollgruppe: BTC/ETH/SOL/USDC-Feeds sind frisch (7 Stück) → Methode valide.

**Abdeckung (Top-40-DB-Ticker + heißer Kern + Long Tail, 49 geprüft):**

| Ticker | Underlying-Feed | Token-Feed (Wrapper) | Befund |
|---|---|---|---|
| AAPL | `AAPL / USD` **348 d tot** | — | eingeschlafen |
| NVDA | `NVDA / USD` **348 d tot** | `NVDAx -- xStocks Agg` 6 d / Quote `NVDAx/USD` 12 h | Token-Feed = Birdeye-DEX-Preis des xStocks-Mints — kein Referenzkurs |
| TSLA | `TSLA / USD` **544 d tot**, V2 „TSLA Price" 877 d | `TSLAx -- xStocks Agg` 4 d | wie NVDA |
| META | `META-USD` **152 d tot**, V2 769 d | tot | eingeschlafen |
| SPY / QQQ | — | `SPYx`/`QQQx` Agg 4–7 d, Quote 12–15 h | nur Wrapper-Preis |
| GOOGL, MSTR, MU | — | Agg-Feeds 4–21 d alt | nur Wrapper-Preis |
| **PLTR, HOOD, COIN, GLD, LLY, XOM, KO, PEP, AVGO, CRWD, UNH** | **—** | **—** | **gar kein Feed, auch kein toter** |
| MSFT, AMZN + alle übrigen 36 | — | — | gar kein Feed |

(Stolperstein dokumentiert: ein frischer „GME/USD"-Feed existiert — das ist
ein Memecoin zu $0.0005, nicht die Aktie.)

**→ 0/49 Ticker mit frischem Underlying-Feed. 0/11 Long-Tail-Tickern haben
überhaupt ein Switchboard-Konto.**

**Warum:** Switchboard ist ein **Pull-Oracle** — On-Chain-Werte entstehen
nur, wenn jemand das Update baut und die Crank-Transaktion bezahlt. Lesen
ist kostenlos (öffentliche Konten), aber **niemand crankt US-Equities**; die
wenigen Equity-Konten stammen aus toten Experimenten (2024/2025), und die
gepflegten „Equity"-Feeds (SPYx, NVDAx, QQQx, SPACEX, OPENAI) preisen laut
ihrer Job-Definition den **tokenisierten Wrapper via Birdeye-DEX-Preis** —
das haben wir über Jupiter längst besser. Switchboards Equity-Angebot
(Surge-Streaming) ist off-chain und Subscription-pflichtig.

**Integrationsaufwand, falls man es erzwingen wollte:** eigenen Feed
definieren + selbst cranken = wir wären der Preis-Publisher: (a) es braucht
eine Equity-Datenquelle im Oracle-Job — genau die liegt hinter Paywalls,
(b) Crank-Kosten trägt der Poster (Tx- + Prioritätsgebühren; 40 Ticker im
10-s-Takt ≈ 350k Tx/Tag), (c) SDK/Quote-Flow-Integration. Das ist kein
„kostenloser Referenzkurs", sondern ein selbstgebautes Oracle — dann lieber
direkt Option C (delayed Provider, API statt Chain).

**VERDIKT: NEIN — Integration lohnt nicht.** Switchboard liefert heute
keine gepflegten On-Chain-Referenzkurse für US-Aktien, erst recht nicht für
den Long Tail.
**Konsequenz:** Option B ist raus. Es bleibt: On-Chain-Pyth (Messung 6) für
den heißen Kern, Rest ehrlich ohne Referenz (NULL, kein Spread); falls mehr
Abdeckung gewünscht → Option C prüfen oder Pyth Pro bezahlen
(Entscheidung Auftraggeber). Wiederholung der Messung:
`npx tsx scripts/measure/measure-7-switchboard.ts` (Crossbar-Namen werden in
`scripts/measure/.cache/switchboard-feed-names.json` gecacht).
