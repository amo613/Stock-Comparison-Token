# Vergleichsplattform für tokenisierte Aktien auf Solana — Bauplan v3

Adressat ist ein Coding-Agent. Dieses Dokument konsolidiert ZWEI Konversationen
und die eigenen Messungen des Auftraggebers. Es ist die einzige gültige
Fassung. Abweichungen bitte zurückfragen, nicht eigenmächtig umbauen.

Begleitdateien: `schema.sql`, `.env.example`.

---

## 0. Entscheidungsprotokoll — festgelegt, nicht neu verhandeln

| # | Entscheidung | Herkunft |
|---|---|---|
| 1 | Vergleichsplattform wird gebaut, Preisvergleich ist die Überschrift. Handelbarkeits-Ampel ist Spalte/Filter, nicht Startseite. | Auftraggeber |
| 2 | **Kein Geyser.** Helius-Streaming kostet 20 Credits pro MB; 1M Credits = 50 MB/Monat. Dauerstreaming von 20 Token × 3 Pools sprengt das in Stunden. Geyser ist zudem nicht im Free-Tier. | alter Chat, gerechnet + Auftraggeber |
| 3 | **Kein eigenes Pool-Decoding.** JupiterZ ist ein RFQ-System: Market Maker stellen Off-Chain-Liquidität, oft 5–20 bps besser als On-Chain-Routing. Ein eigener Pool-Indexer sieht diese Liquidität nicht — er wäre aufwendiger UND falscher. | alter Chat |
| 4 | **Kein permanenter WebSocket zu Helius.** Muster: Jupiter REST → eigener Poller → Redis Pub/Sub → eigener WebSocket → alle Browser. Kanal pro Token, nicht pro Nutzer. | alter Chat + Auftraggeber |
| 5 | **Kein festes Tier-System.** Stattdessen Basis-Sweep + Prioritätswarteschlange mit Score (Abschnitt 6). Frühere A/B/C-Tiers aus Plan v2 sind gestrichen. | alter Chat |
| 6 | **Kein Ondo-API-Key.** Angefragt, abgelehnt — nur für bestimmte Geschäftskunden. Fairer Wert kommt aus Pyth × On-Chain-Multiplikator, dafür braucht es niemanden. | dieser Chat |
| 7 | Registry über Jupiters Tag-Endpunkt (inkl. Emittenten-Tags). Handarbeit nur noch: Rechtsstruktur-Tabelle mit ~6 Zeilen. | alter Chat |
| 8 | Start Solana-only. Coinbase/Base und Dinari (Solana angekündigt, nicht live) sind v2. | Auftraggeber |
| 9 | Discovery-Job alle 3 Stunden nimmt neue passende Token automatisch auf. | Auftraggeber |
| 10 | Nicht-verwahrend, Handel über Jupiter Ultra, Nutzer signiert selbst. Kein eigenes Solana-Programm. | beide Chats |
| 11 | Gebühr über Jupiter-Referral. Jupiter behält 20 %; gesetzte Gebühr beschränkt Routing auf Iris. Bis zur Messung in Woche 6: **Gebühr = 0**. | beide Chats |
| 12 | Jupiter-Rate-Limits gelten **pro Organisation**, nicht pro Key. Mehrere Keys stapeln sich nicht. Skalierungspfad: Developer-Plan 25 $/Monat = 10 RPS. | alter Chat |

---

## 1. Gemessene Ausgangslage (Skript des Auftraggebers, `stock_overlap.py`)

Diese Zahlen sind gemessen, nicht geschätzt. Sie definieren das Produkt.

- Token je Emittent: **xStocks 686, Ondo 442, Backpack 11** (+8 Shift-Hebelprodukte, separat).
- **183 Underlyings existieren bei mindestens zwei Emittenten** (xStocks ∩ Ondo)
  — darunter alles Prominente: AAPL, NVDA, TSLA, MSFT, META, GOOGL, AMZN, SPY, QQQ.
- **11 Underlyings bei allen dreien:** BOT, HOOD, INTC, LLY, MRNA, MSTR, MU,
  NBIS, SKHY, SNDK, SPCX. Flaschenhals ist Backpack (nur 11 im Katalog).
- Aktiv gehandelt (Trader + Liquidität) sind heute nur **~20–25 Titel**. Die
  183 sind das *Vergleichsuniversum*, die ~25 sind der *heiße Kern*.
- Auffällige Preisabweichungen xStocks vs. Ondo im Roh-`usdPrice`:
  INTC 13,9 %, LLY 15,3 %, **MRNA 28,1 %**, MU 10,1 %, SNDK 8,3 %.
- `NBISx` hat `usdPrice: 0` — existiert, aber ohne Pool. Musterbeispiel für den
  Status `dead`/`issuer_only`.
- MSTR-Namenskonflikt ist ein False Positive (Rebrand MicroStrategy → Strategy).
- Markt gesamt: tokenisierte Aktien haben Mitte Juli 2026 ~2,3 Mrd. USD
  erreicht; Coinbase hat auf Base eigene Token (B20) gestartet. Grund für
  Entscheidung #8 als bewusste v1-Grenze.

### 1.1 Die wichtigste offene Frage in diesen Zahlen

Die großen Abweichungen (MRNA 28 %!) sind sehr wahrscheinlich **keine echten
Spreads, sondern Einheiten-Unterschiede**: Ondo-Token sind nicht 1:1 mit der
Aktie (Abschnitt 3). Ob Jupiters `usdPrice` roh oder bereits Scaled-UI-skaliert
ist, ist unbekannt und wird in Woche 1 gemessen. **Erst danach darf irgendeine
Abweichung als "Spread" angezeigt werden.**

---

## 2. Produktdefinition

**Eine Seite pro Underlying, nicht pro Token.** Auf der Apple-Seite stehen alle
Apple-Token nebeneinander: skalierter Preis, Abweichung vom fairen Wert,
ausführbarer Preis bei 1k/10k/100k, Liquidität, Emittent, Rechtsstruktur,
Einlösbarkeit, Handelbarkeits-Ampel. Kaufen direkt auf der Seite.

**Drei Kategorien, die nie vermischt werden:**

1. **Spot** — das Kernprodukt. 183 Vergleichsseiten (Underlyings mit ≥2
   Emittenten). Underlyings mit nur einem Emittenten bekommen eine einfache
   Seite mit Ampel, aber ohne Vergleichs-Chart.
2. **Gehebelt (Shift)** — TSL2L, SPX3S usw. Eigene Kategorie mit Hebel und
   Richtung. Ein 2x-Long gegen Spot in einen Chart zu legen wäre schlicht
   falsch — die laufen konstruktionsbedingt auseinander. Kein Vergleich mit
   Spot, je ein deutlicher Hinweis.
3. **Pre-IPO** — die wertvollste Vergleichsseite überhaupt. SpaceX existiert
   bei Backpack (SPCX, echte Aktien beim Broker-Dealer mit Einlösungsweg), bei
   PreStocks (SPACEX, SPV-Anteile, deren Übertragung die Unternehmen öffentlich
   für nichtig erklärt haben — Kurssturz 34–40 %) und bei Tessera (tSpaceX).
   Gleicher Name, völlig andere Rechtsqualität. Bei Spot-AAPL sind die
   Wrapper-Unterschiede klein; bei Pre-IPO sind sie riesig. Hier ist der
   Risiko-Layer am meisten wert. Streitstand (bestrittene Übertragungen)
   gehört sichtbar auf die Seite.

**Handelbarkeits-Ampel** je Token: `liquid` / `illiquid` / `issuer_only` /
`dead`. Als Spalte und Filter überall.

---

## 3. Der Preis-Kern: fairer Wert ohne jede Erlaubnis

### 3.1 Der Multiplikator

Beide großen Emittenten nutzen auf Solana **SPL Token-2022 mit der
Scaled-UI-Amount-Extension**. Ein Multiplikator im **Mint-Konto** bildet ab,
wie viele Aktien hinter einem Token stehen (Dividenden-Reinvestition: langsames
Wachstum; Splits: Sprünge). Ondo dokumentiert ausdrücklich, dass dieser Wert
on-chain veröffentlicht ist; xStocks liefert ihn zusätzlich über die
öffentliche API.

Lesen per `getAccountInfo` gegen das Token-2022-Programm. **Kritische Details:**

- Der Wert ist ein **IEEE-754 `f64`, 8 Bytes little-endian**. Als `double`
  dekodieren, NICHT als `u64`. Klassische Fehlerquelle, weil fast alles andere
  auf Solana Integer ist.
- Die Extension führt einen **geplanten neuen Multiplikator mit
  Wirksamkeitszeitpunkt**. Er gilt erst NACH diesem Zeitpunkt — darüber laufen
  Splits. Beide Felder immer mitlesen.
- Der rohe Betrag wird nie skaliert: `ui_amount = roh × multiplikator`.

### 3.2 Die Formeln

```
fairer_tokenpreis  = pyth_aktienkurs × multiplikator
skalierter_preis   = roher_tokenpreis / multiplikator     (Anzeige)
spread_bps         = (roher_preis − fairer_tokenpreis)
                     / fairer_tokenpreis × 10000
```

Intern wird IMMER mit rohen Preisen und rohen Beträgen gerechnet, skaliert wird
an der Oberfläche. Historische Skalierung nutzt den Multiplikator, der zum
jeweiligen Zeitpunkt galt (`shares_multiplier_history`).

### 3.3 Referenzkurs: Pyth

US-Aktien-Feeds, kostenlos, nativ auf Solana (Feed-Konten programmatisch aus
Feed-ID ableitbar) oder bequemer über Hermes (HTTP/SSE, ohne Key). Jeder Preis
kommt mit Confidence-Intervall und Publish-Zeit.

- `is_stale`, wenn Publish-Zeit älter als `stale_ref_max_age_min` oder kein
  gültiger Preis. Pyth liefert außerhalb der Handelszeiten schlicht nichts
  Aktuelles — die Stale-Erkennung ist damit geschenkt, ein eigenes
  Sitzungsmodell entfällt.
- **Bei stale: kein Spread**, Chartbereich grau. Sonst sieht jedes Wochenende
  wie ein Riesen-Spread aus.
- Weites Confidence-Intervall (> `max_conf_ratio_bps`) sichtbar kennzeichnen.
- Kein Pyth-Feed für einen Titel → "kein Referenzkurs" ausweisen, nichts
  heimlich ersetzen.

### 3.4 Woche-1-Beweis mit den eigenen Messdaten

Die Abweichungstabelle aus Abschnitt 1 einmal **normalisiert** neu rechnen
(je Token: `usdPrice`-Interpretation klären, durch/mal Multiplikator, gegen
Pyth stellen). Erwartung: Die 28 %-MRNA-Abweichung kollabiert weitgehend; was
übrig bleibt, ist echter Spread aus dünner Liquidität. **Bevor dieser Test
nicht gelaufen ist, wird kein Spread veröffentlicht.**

---

## 4. Datenquellen — alle ohne Sondererlaubnis

| Quelle | Liefert | Kosten |
|---|---|---|
| **Jupiter Tokens-API, Tag `stocks`** | Gesamtliste aller tokenisierten Aktien in EINEM Call: `usdPrice`, `liquidity` (aggregiert, inkl. allem was Jupiter sieht), `holderCount`, `isVerified`, Emittenten-**Tags**, `mcap`, Stats-Blöcke (`stats1h.numTraders`, Buy/Sell-Volumen), `priceBlockId`, `updatedAt` | frei |
| **Jupiter `/price/v3`** | Preise für bis zu 50 Mints pro Call | frei |
| **Jupiter `/swap/v2/order` + `/execute`** | Ausführbarer Preis inkl. RFQ-Liquidität, Route, Swap-Bau. Execute kostet ausdrücklich 0 Credits | frei |
| **Solana RPC (Helius Free)** | `getAccountInfo` auf Mint-Konten: Multiplikator, Supply, Decimals. Wenige Calls/Stunde | frei |
| **Pyth / Hermes** | Referenz-Aktienkurs, Confidence, Publish-Zeit | frei |
| **xStocks öffentliche API** (`api.backed.fi/api/v2/public/*`) | Metadaten inkl. ISIN + Underlying-Symbol, Multiplikatoren, Proof of Reserves, Corporate-Action-Kalender, `isTradingHalted` | frei, ohne Auth |
| **Ondo öffentliche Doku** | Rechtsstruktur, Einlösbarkeit — handgepflegt in `issuer` | frei |

Emittenten-Zuordnung: primär über Jupiters Emittenten-Tags; Fallback
Suffix-/Namensregel (`AAPLx`→Backed, `AAPLon`→Ondo; drei Backpack-Token haben
keinen Tag und werden per Name erkannt); Verifikation über Mint-Authority;
Rest → `pending_review` in der Admin-Sichtung.

---

## 5. Architektur

```
   Jupiter REST  ──▶ ┌────────────┐    ┌──────────────┐    ┌─────────┐
   Pyth Hermes   ──▶ │  worker    │──▶ │ Redis        │──▶ │ ws-fan- │──▶ Browser
   Solana RPC    ──▶ │  (BullMQ)  │    │ Pub/Sub +    │    │ out     │
   xStocks pub.  ──▶ │  Poller,   │    │ Cache +      │    └─────────┘
                     │  Scheduler,│    │ Due-Queue    │
                     │  Discovery │    └──────────────┘
                     └─────┬──────┘
                           │
                    ┌──────▼───────┐         ┌─────────────┐
                    │ Neon Postgres│ ◀────── │ web (Next)  │
                    │ timescaledb  │         └─────────────┘
                    └──────────────┘
```

Drei kleine Dienste auf Railway (worker, ws-fanout, web) plus Neon und Redis.
TypeScript durchgehend. Drizzle oder Kysely (kein schwerer ORM,
Zeitreihen-Queries handgeschrieben), BullMQ.

**Neon-Randbedingungen (Apache-2-Timescale):** Hypertables, `time_bucket`,
`first`, `last`, `drop_chunks` verfügbar; Compression, Continuous Aggregates
und `add_retention_policy` NICHT. Deshalb: Rollups als normale Hypertables per
Job (Muster in `schema.sql`), Retention per `drop_chunks`-Job. Scale-to-Zero
kann produktiv auftreten (alles zeitgesteuert) — Timeouts großzügig,
Connection-Pooling korrekt (gepoolte URL für Web, direkte für Migrationen).

---

## 6. Die Preis-Pipeline (Herzstück)

### Schicht 1 — Basis-Sweep

Alle 30 Sekunden EIN Call auf den Tag-Endpunkt → alle ~1.190 Token mit Preis,
Liquidität, Tradern, Volumen. Kostet ~0,03 RPS. **Damit ist kein Token je älter
als 30 Sekunden**, egal wie unwichtig er ist.

Vorbehalt aus dem alten Chat, in Woche 1 zu messen: Payload-Größe (mehrere MB?)
und ob die Preise dort so frisch sind wie in `/price/v3` oder serverseitig
gecacht. Falls zu alt: Fallback auf `/price/v3` in 24 Batches (~1.190/50) —
auch das ist billig.

### Schicht 2 — Prioritätswarteschlange (keine Tiers)

Jeder Token hat ein `next_due_at` in einer Redis-Sorted-Set. Ein Worker läuft
im Takt des RPS-Budgets, nimmt die **50 überfälligsten** Mints, holt sie in
EINEM `/price/v3`-Call und setzt jeweils neu:

```
intervall = basis / (aktivität × viewer × volatilität × marktzeit)
```

- **Aktivität** — aus `stats1h.numTraders` und Volumen, kommt gratis aus dem
  Basis-Sweep, als EMA geglättet.
- **Viewer** — hat gerade jemand die Seite offen? Kommt aus den Subscriptions
  des eigenen WebSockets. Faktor 10, beim Öffnen sofort fällig stellen. Die
  stärkste Information, und sie kostet nichts.
- **Volatilität** — Preis seit letztem Poll > X bps bewegt → temporär
  hochstufen, nach Minuten abklingen.
- **Marktzeit** — Pyth stale (Börse zu, Wochenende) → Referenz steht still,
  Sekundenauflösung bringt nichts → Faktor runter.

Warum besser als Tiers: Der 50er-Batch ist immer voll — keine leeren Slots für
tote Token, keine Wartezeit für heiße. Ein einziger Regler (RPS-Budget);
Budget verdoppeln halbiert alle Intervalle. Die Queue ist flüchtig und wird
nach jedem Neustart aus dem nächsten Basis-Sweep neu aufgebaut — kein Zustand,
der kaputtgehen kann.

Budget Free-Tier (1 RPS gesamt): ~0,03 Sweep + ~0,7 Scheduler + Rest für
Quotes/Order. ~0,7 RPS × 50 Mints ≈ 3 Mio. Mint-Refreshes/Tag — 40 heiße Token
im 2-Sekunden-Takt passen hinein. Developer-Plan (25 $/Monat, 10 RPS) macht
daraus überall Sub-Sekunde; das ist der Skalierungsknopf, kein Umbau.

### Ausführbare Quotes (1k / 10k / 100k)

Nicht für alle: nur für Token **mit aktiven Viewern** und die Top ~25 nach
Aktivität, alle 15 s, Redis-gecacht. Der Rest bekommt Quotes on demand beim
Seitenaufruf. Der ausführbare Preis inkl. RFQ ist die Zahl in der
Wrapper-Tabelle — der Mittelkurs ist nur Chartmaterial.

### Multiplikator-Job

Kein Streaming. Polling per `getAccountInfo`: Token mit Viewern und Top-25
alle 15 min, Rest täglich im Discovery-Lauf. Steht ein `pending_multiplier`
mit Zeitpunkt an, wird kurz danach erneut gelesen. Jede Änderung landet in
`shares_multiplier_history`.

---

## 7. Der eigene WebSocket (Fan-out)

```
Jupiter REST → Poller → Redis Pub/Sub → ws-fanout → alle Browser
```

- **Kanal pro Token** (`price:AAPLx`), nicht pro Nutzer. Tausend Besucher auf
  derselben Seite kosten exakt so viel wie einer.
- Subscriptions laufen **rückwärts als Scheduler-Signal**: Kanal bekommt
  Abonnenten → Viewer-Faktor an, sofort fällig. Letzter weg → nach 60 s
  abklingen.
- Jede Nachricht trägt `priceBlockId` und `updatedAt` aus der
  Jupiter-Response. Das Frontend zeigt das Alter an, statt eine tote Linie als
  live auszugeben — ehrlicher als jeder still ausfallende Stream.
- Frontend-Chart: **`liveline`** (npm, MIT, React; Single-Canvas,
  framerate-unabhängiger Lerp). Kann Multi-Series mit gemeinsamen Achsen und
  Umschalter pro Serie, Candlesticks mit Live-Kerze, Linie/Kerze-Morph und
  Zeitfenster-Buttons — trägt damit den Unified Chart selbst (eine Linie pro
  Wrapper + Referenzlinie), nicht nur die Live-Linie. Pausiert bei
  unsichtbarem Tab. Bei 1–2-Sekunden-Daten visuell nicht von echtem Streaming
  zu unterscheiden.
  Selbst zu bauen bleiben zwei Dinge: die graue Stale-Hinterlegung (Overlay
  über dem Canvas) und der Spread-Unterchart (zweite Liveline-Instanz).
- **Kein permanenter Helius-WebSocket.** Optional und erst nach Messung
  (eine Stunde, ein Apple-Pool, Credits im Dashboard ablesen): Pool-Streaming
  für maximal die Top 5 — v2-Thema.

---

## 8. Handel

Jupiter Ultra: Quote → `/order` → Nutzer signiert in seiner Wallet →
`/execute` (0 Credits). Nicht-verwahrend, Ergebnis in `swap_log`. Günstigste
Route vorausgewählt; bewusste Wahl eines anderen Wrappers (z. B. einlösbar
statt billigst) sichtbar und mit einem Satz begründet.

**Gebühr:** `JUPITER_FEE_BPS=0` bis Woche 6. Dann messen: Routenqualität mit
vs. ohne Gebühr über Top 10 × drei Ordergrößen. Ist die Verschlechterung
größer als die Gebühr, trägt das Erlösmodell nicht und muss neu gedacht
werden. Jupiter behält 20 % der Gebühr; gesetzte Gebühr beschränkt Routing
auf Iris.

---

## 9. Discovery (alle 3 Stunden)

```
1. SAMMELN     Tag-Endpunkt (primär) + xStocks public (ISIN-Anreicherung)
2. VORFILTER   bekannt? abgelehnt-als-not_equity? -> überspringen
3. ZUORDNEN    Emittenten-Tag -> Suffix/Name-Fallback -> Mint-Authority-Check
               Kategorie: spot | leveraged (Shift-Erkennung) | pre_ipo
               kein Match -> discovery_candidate 'pending_review' (NIE wegwerfen)
4. MESSEN      Mint lesen (Multiplikator!), Liquidität/Trader/Volumen aus
               Sweep-Daten, Quote-Tiefe für Kandidaten der Top-Liste,
               Pyth-Kurs -> fair_value -> spread
5. EINSTUFEN   liquid      liquidity >= min_liquidity_usd
                           AND traders_24h >= min_traders_24h
                           AND depth_10k_bps <= max_impact_10k_bps
               illiquid    Preis > 0, aber Schwellen verfehlt
               issuer_only usdPrice = 0 / kein Markt, Emittent bietet Mint/Redeem
               dead        sonst          (Beispiel: NBISx mit usdPrice 0)
6. HYSTERESE   Statuswechsel erst nach 3 Läufen bergauf (~9h) bzw.
               8 Läufen bergab (24h) — verhindert Flackern der Ampel
7. PFLEGEN     issuer_count je Underlying aktualisieren (Vergleichsseite ab 2),
               discovery_run protokollieren
```

---

## 10. Risiko-Layer

`issuer`-Tabelle, ~6 Zeilen, handgepflegt: Rechtsträger (z. B. "Backed Assets
(JE) Limited", Jersey), Instrumententyp (Schuldverschreibung /
Tracker-Zertifikat / Broker-Dealer-Verwahrung / SPV-Anteil), Deckung,
Verwahrer, Einlösbarkeit (xStocks: KYC + 5.000 USD Minimum direkt beim
Emittenten, Sekundärmarkt ohne Minimum), Attestierungen/Proof-of-Reserves-Link,
Risikonotizen, `reviewed_at` (Admin-Warnung nach 90 Tagen).

Pre-IPO-Seiten ziehen hieraus ihren Wert: gleicher Firmenname, drei völlig
verschiedene Rechtskonstrukte, inklusive des dokumentierten
PreStocks-Vorfalls.

---

## 11. Frontend

- **Übersicht:** alle Underlyings, Filter Kategorie + Ampel + "vergleichbar
  (≥2 Emittenten)", Suche via `pg_trgm`.
- **Asset-Seite (Spot):** Unified Chart auf Basis von `liveline`
  (Multi-Series: fairer Wert als Referenzlinie, grau wenn stale via Overlay;
  eine Linie je Wrapper, alle skaliert; Spread als zweite Instanz darunter),
  aufklappbare Wrapper-Tabelle, Kaufen-Button.
- **Alters-Badge** an jedem Preis (aus `updatedAt`/`priceBlockId`).
- **Multiplikator-Hinweis** je Token: wie viele Aktien hinter einem Token
  stehen, letzte Änderung. Erklärt, warum ein Token nicht zum Aktienkurs
  notiert — zeigt sonst niemand.
- **Pre-IPO-Seiten** mit deutlicher Rechtsqualitäts-Gegenüberstellung.
- **Gehebelt** separat, mit Hebel/Richtung, ohne Spot-Vergleich.
- **Admin-Sichtung** für `pending_review` + Registry-Alterswarnungen.

---

## 12. API

```
GET  /api/underlyings?q=&category=&tradability=&comparable=
GET  /api/underlyings/:ticker                     Seite: Underlying + alle Token
GET  /api/underlyings/:ticker/chart?range=&iv=
GET  /api/tokens/:mint
GET  /api/tokens/:mint/quote?size=&side=          on demand, gecacht
GET  /api/issuers/:slug
POST /api/swap/order
POST /api/swap/execute
GET  /api/admin/candidates?status=pending_review
POST /api/admin/candidates/:mint/map
WS   /ws   Kanäle: price:<symbol>                 (ws-fanout-Dienst)
```

---

## 13. Bauplan, 8 Wochen

### Woche 1 — Fundament + die fünf Messungen

Infrastruktur (Neon, Redis, Railway, Repos) und dann MESSEN, bevor gebaut wird:

1. **Multiplikator-Decoder** gegen echte Mints (min. 1× Ondo, 1× xStocks)
   verifizieren — f64 LE, pending-Wert, Zeitpunkt.
2. **Ist Jupiters `usdPrice` roh oder skaliert?** Gegen Multiplikator + Pyth
   prüfen. Entscheidet die halbe Anzeige-Logik.
3. **Normalisierungs-Beweis:** die gemessene Abweichungstabelle (MRNA 28 % …)
   normalisiert neu rechnen. Erwartung: kollabiert weitgehend.
4. **Tag-Endpunkt:** Payload-Größe + Frische vs. `/price/v3`.
5. **Pyth-Abdeckung** über die 183 (mindestens über die Top 25).

### Woche 2 — Registry + Basis-Sweep
Tag-Endpunkt-Sync mit Kategorie- und Emittenten-Zuordnung, `issuer`-Tabelle
von Hand, Multiplikator-Job, Sweep alle 30 s.
**Akzeptanz:** Alle ~1.190 Token in der DB, korrekt kategorisiert, 183
Underlyings als `comparable` markiert, Apple end-to-end mit aktuellem
Multiplikator.

### Woche 3 — Scheduler, fairer Wert, Spread
Redis-Due-Queue mit Score, Pyth-Anbindung, `fair_value`/Spread, Rollups,
Retention.
**Akzeptanz:** (a) Wochenende ohne Phantom-Spreads; (b) skalierte Ondo- und
xStocks-Preise desselben Underlyings in gleicher Größenordnung; (c) Titel ohne
Pyth-Feed zeigt "kein Referenzkurs"; (d) Viewer-Signal senkt das Intervall
eines Tokens nachweislich unter 5 s.

### Woche 4–5 — Frontend + ws-fanout
Übersicht, Asset-Seite, Chart mit Interpolation, Alters-Badge, ws-fanout mit
Kanal-pro-Token und Scheduler-Rückkopplung.
**Akzeptanz:** Zwei Browser auf derselben Seite = ein Poll-Strom; ein Fremder
versteht ohne Erklärung, welcher Wrapper günstiger ist und warum keiner exakt
zum Aktienkurs notiert.

### Woche 6 — Handel
Wallet, Ultra Order/Execute, `swap_log`. **Gebühren-Messung** (Abschnitt 8),
erst danach Gebühr ≠ 0.
**Akzeptanz:** echter Swap läuft durch, Signatur im Log.

### Woche 7 — Discovery + Risiko-Layer + Pre-IPO
3h-Job komplett mit Hysterese, Emittenten-Seiten, Pre-IPO-Seiten,
Admin-Sichtung.
**Akzeptanz:** künstlich zurückgesetzter Token steigt in 3 Läufen selbst
wieder auf; unbekannter Mint landet in der Sichtung; SpaceX-Seite zeigt die
drei Rechtskonstrukte nebeneinander.

### Woche 8 — Alerts, Politur, Launch.

---

## 14. Nicht in v1

Geyser / permanentes Pool-Streaming (v2: nach Messung, max. Top 5) ·
Coinbase/Base · Dinari (Solana nicht live) · Mint/Redeem als ausführbare
Aktion · Primärmarktpreise ohne öffentliche Quelle (Ondo) · eigenes
Solana-Programm · Portfolio-Tracking · mehrere Jupiter-Keys (zwecklos, Limits
pro Organisation).

## 15. Risiken

| Risiko | Umgang |
|---|---|
| Multiplikator falsch dekodiert → plausible, aber falsche Zahlen | Woche-1-Verifikation + Normalisierungs-Beweis; ohne bestandenen Test kein Spread live |
| `usdPrice`-Semantik (roh vs. skaliert) falsch angenommen | Messung 2 in Woche 1, vor jeder Anzeige-Logik |
| Tag-Endpunkt gecacht / Payload zu groß | Messung 4; Fallback `/price/v3` in 24 Batches |
| Jupiter-Abhängigkeit (bewusster Trade-off) | Preisquelle hinter Interface; Pool-Decoding bleibt als v2-Ausweg dokumentiert |
| Pyth-Lücken bei den 183 | ehrlich "kein Referenzkurs", nie ersetzen |
| Gebühr verschlechtert Routen | Messung Woche 6 vor Aktivierung |
| Rate-Limit-Decke bei Wachstum | 25 $-Plan = 10 RPS, ein Regler, kein Umbau |
| Registry veraltet | `reviewed_at`, Admin-Warnung nach 90 Tagen |
