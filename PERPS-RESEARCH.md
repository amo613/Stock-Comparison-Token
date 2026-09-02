# PERPS-RESEARCH — Equity-Perps, Index-Markt & Foundation-Förderung

Recherchiert am 01.09.2026 (zwei parallele Research-Läufe, Quellen inline).
Anlass: Feedback aus dem Solana-Team (zu generic, Richtung Perps/MM-Tooling/
Backpack Securities) + Armins Idee eines „Perp-DEX light" auf unsere Werte.

---

## 0. Kernbefunde (TL;DR)

1. **Die Solana-Equity-Perp-Lücke ist real und wird öffentlich benannt** —
   es gibt keinen dominanten Aktien-Perp-Venue auf Solana (Blockworks nennt
   das explizit als offene Lücke, inkl. der ungenutzten xStocks-Composability).
2. **Der Markt explodiert:** RWA-Perps $821 Mrd. Volumen in ~5 Monaten über
   17 Venues; Aktien-Anteil wuchs Jan→Mai 5,7× auf $15,6 Mrd./Woche —
   getrieben von Halbleiter-Titeln (SNDK ~$2,9 Mrd./Woche, MU, INTC) — exakt
   den Titeln, die auch bei unseren Wrappern heiß sind.
3. **Wrapper-Perps existieren on-chain NIRGENDS** (nur Kraken als CEX,
   non-US), **Wrapper-Spread-Märkte existieren nirgends**. Armins Idee ist
   belegt unbesetzter Raum.
4. **Referenzpreise sind überall die Achillesferse UND kostenpflichtig
   geworden** (Pyth $5–10k/Monat, Chainlink Enterprise, Stork nur 8 Assets).
   Zwei Großvorfälle 2026 (SK Hynix: $57M Liquidationen durch EINEN anomalen
   Pre-Market-Print; Ostium: $24M via kompromittiertem Oracle-Key) beweisen:
   Oracle-Qualität entscheidet über Leben und Tod eines Perp-Venues.
5. **Niemand rechnet den Token-2022-Multiplikator ein** — ohne ihn ist jeder
   generische Aktienfeed für Ondo-/xStocks-Token der falsche Preis. Unsere
   „Referenzrate pro Token" (fair = Kurs × Multiplikator) + Staleness-
   Ehrlichkeit + Ampel + Rechtsqualität ist ein belegtes Alleinstellungsmerkmal.
   CF Benchmarks (Kraken) macht für seine xStocks-Indizes GENAU unsere
   PR/TR-Multiplikator-Konvertierung — Validierung unserer Mechanik.
6. **Förderweg klar:** Kein passendes RFP, aber maximale strategische Passung
   („Internet Capital Markets", 95 % des Tokenized-Equity-Volumens auf
   Solana). Weg: Superteam-Germany-Grant (bis $10k, ~1 Woche) sofort +
   Open Proposal ~$50–60k/6 Monate; Pitch-Entwurf unten fertig.

---

## 1. Venue-Landschaft

### Solana

| Venue | Aktien-Perps? | Details |
|---|---|---|
| **Pacifica** | ✅ 10 Märkte | TSLA, NVDA, GOOGL, PLTR, HOOD, MSTR, SAMSUNG, SKHYNIX, CRCL, **SPCX** + SP500/Rohstoffe/FX; Equities 10x; 24/7 inkl. Wochenende, Funding stündlich; >$220 Mrd. kumulativ (Gesamt, Equity-Anteil unklar). **RWA-Preisquelle NICHT dokumentiert** — offene Tür für uns. |
| **gTrade (Gains) Solana** | ✅ 35+ Aktien | 1,1–50x; Handel NUR Mo–Fr 9:35–16:00 ET; außerhalb eingefroren, „Stop losses not guaranteed"; Chainlink-DON; keine US-Nutzer. |
| **GMX-Solana** | ✅ 10 US-Titel | SPY, QQQ, AAPL, NVDA, TSLA, AMZN, GOOGL, MSFT, META, MSTR; Oracle: Chainlink Data Streams (24/5). |
| Jupiter Perps | ❌ | Nur SOL/ETH/wBTC (bis 100x); stattdessen Polymarket-Integration. |
| Drift → **Velocity** | ❌ | April 2026 ~$295M-Hack (DPRK, Social Engineering), Relaunch mit Tether-Kreditlinie; nur „positioniert" für xStocks-Cross-Margin. |
| Flash Trade | ✝️ | Shutdown 08/2026. Zeta→Bullet: nur Krypto. |
| **Adrena** | 🔜 | Relaunch als „Traditional Markets Perps DEX" angekündigt (bis 100x, Autonom-Oracle); sehr klein. |
| **Arbital** (YC S26) | Aggregator | Terminal: xStocks-Spot + „equity-linked perps bis 40x" über 14 Solana-Perp-DEXs geroutet; $1,35 Mrd. Beta-Volumen. |

### Übergreifend (das große Volumen)

- **Hyperliquid HIP-3 / trade[XYZ]**: 98–99 % des HIP-3-Volumens bei EINEM
  Deployer; 30+ Equities + Indizes + **Pre-IPO-Perps („IPOPs": SpaceX-artige
  mit interner Preisfindung)**; Equity 5x (tw. 10x); **$9,4 Mrd.
  Equity-Volumen/30 Tage**, Peak >$1 Mrd./Tag; Distribution u. a. als
  „MetaMask Perps".
- **Ostium (Arbitrum)**: 35 US-Aktien; bis 100x intraday mit Auto-Flat 15:45
  ET, **Overnight-Cap 10x**, Wochenende komplett zu; Rollover (SOFR+1–2 %)
  statt Funding; >$46 Mrd. kumulativ. Juli 2026: $18–24M-Exploit über
  kompromittierten Stork-Signer-Key.
- **Kraken xStocks Perps** (seit 24.02.2026, Bermuda, non-US): 10 Märkte auf
  AAPLx…TSLAx, 20x, 24/7 — **weltweit einziges Perp-Produkt mit dem
  Wrapper selbst als Referenz** (CF-Benchmarks-Indizes).
- Weitere: Vest (Base; Jane-Street-Seed; 24/7 mit 1 % Weekend-Fee), Aster
  (Aktien-Perps 50x, Session-Struktur), Injective/Helix (Pre-IPO: OpenAI,
  SpaceX, Anthropic — via Seda+Caplight), Coinbase (SpaceX-Pre-IPO-Futures,
  reguliert), Synthetix (Equities nur angekündigt).
- **Marktgröße** (CoinMarketCap, Mai 2026): $821,8 Mrd. über 17 Venues in ~5
  Monaten; CEX-Anteil 72 %; Aktien 12,3 % aber am schnellsten wachsend
  (5,7× in 4 Monaten); Pre-IPO erst 0,04 %. Nur 4,1 % des RWA-Perp-Volumens
  settelt gegen tokenisierte Kontrakte.

---

## 2. Index-Preise & das Börsenschluss-Problem (Kernfrage)

**Provider-Landschaft:** Pyth Pro (US-Equities $5.000/Monat, All-Asset
$10.000; $7,49M ARR; Blue-Ocean-Exklusivdeal für 24/5; on-chain nur unsere
gemessenen 16 Live-Feeds) · Chainlink Data Streams 24/5 (Enterprise-Pricing,
Fokus Base/Coinbase) · Stork (nur 8 Assets; Exploit-Reputationsschaden) ·
Redstone (tokenisierte Fonds) · Switchboard (0 Underlying-Equity-Feeds,
Messung 7) · **CF Benchmarks** (FCA-reguliert; ~100 xStocks-Indizes mit
PR/TR-Multiplikator-Konvertierung + Corporate-Actions-Feed — unsere Mechanik,
reguliert verpackt) · Autonom (Solana, „RWA-Oracle", 29 Pre-IPO-Feeds,
Partner von Adrena).

**Die vier Modelle für Börsenschluss/Wochenende:**

1. **Interne 24/7-Preisfindung (XYZ/HIP-3):** Nach Close wandert der Preis
   per EWMA über das EIGENE Orderbuch (τ≈1 h für Equities), Bounding-Band
   ±(1/Max-Hebel) um den letzten externen Preis verhindert
   Mark-Liquidationen; Funding erzwingt Konvergenz bei Wiedereröffnung.
2. **Handelspause (Ostium, gTrade):** Ostium schließt komplett + Overnight-
   Hebel-Cap 10x + Auto-Flat für Intraday-Hebel; gTrade friert ein und warnt,
   dass Montags-Gaps durchliquidieren können.
3. **Gap-Risiko als Gebühr (Vest):** 24/7, aber 1 % Weekend-Fee (Offchain-
   Hedge über CME/Nasdaq).
4. **24/7-Wrapper als Index (Kraken × CF Benchmarks):** Referenz ist der
   durchgehend handelnde tokenisierte Spot — das Problem verschwindet per
   Konstruktion, importiert aber die dünne Wochenend-Liquidität der Wrapper.

**Empirie:** Wochenendvolumen nur 8,3 % (synthetische Perps verlieren ~85 %);
gefährlichste Momente sind die Übergänge 9:30/16:00 ET; „Most current
protocols ignore dividends" → Corporate Actions sind die ungelöste Flanke
(unsere Multiplikator-Historie ist genau dafür gebaut).
**SK-Hynix-Vorfall (11/2025):** EIN anomaler Pre-Market-Print (−28,7 % auf
Koreas NXT) wurde zum Oracle-Preis → 17,9 % Kontrakt-Crash, $57,4M
Liquidationen; Deployer trägt das Oracle-Risiko allein, keine Entschädigung.
→ Dieselbe Lektion wie unsere Messung 3: dünne Quellen sind als Orakel toxisch.

---

## 3. Listing auf fremder Infrastruktur

- **Hyperliquid HIP-3 = einziges echtes Permissionless-Modell**, aber:
  **500.000 HYPE Stake (~$30M+)**, 183 Tage gebunden, Deployer betreibt den
  Oracle SELBST (~3-s-Takt) und haftet mit Slashing 20–100 %; Fee-Share 50 %.
  → Für uns ausgeschlossen.
- Alle anderen (Ostium, Pacifica, gTrade, GMX-Solana, Aster, Kraken):
  **kuratierte Team-Listings mit festem Oracle-Partner** — kein öffentliches
  Dritt-Listing.
- **Realistischer Einstieg als Index-Provider:** Zulieferer-Muster
  Stork→Ostium, Autonom→Adrena, CF Benchmarks→Kraken. Konkret spannend:
  **Pacificas RWA-Preisquelle ist undokumentiert** und Adrena sucht gerade
  seine Traditional-Markets-Identität — beides Ansprechkandidaten.

---

## 4. Die belegten Lücken

1. **On-chain-Perps auf Wrapper-Token: 0 Treffer** (nur Kraken als CEX).
2. **Wrapper-Spread-Märkte (TSLAx vs. TSLAon, Wrapper vs. Aktie): 0 Treffer**
   in allen 17 Venues, allen Dokus, der Blockworks-Landscape.
3. **Offene (kostenlose) Equity-Referenzrate für den tokenisierten Long
   Tail: existiert nicht** — Paywall, Mini-Abdeckung oder falsches Objekt.
4. Blockworks benennt explizit: xStocks-Spot-Composability (Perp mit
   Wrapper-Collateral/Cross-Margin) ist auf Solana nicht operationalisiert.

---

## 5. Solana-Foundation-Förderung

**Programme:** (a) Milestone-Grants für Public Goods (Open Source Pflicht,
Ø ~$40k, RFP-Infra bis $275k), (b) Convertible Grants (kommerziell,
wandelbar), (c) RFPs. Antrag: solana.org/grants, Entscheidung ~3 Wochen.
**Schneller Einstieg für Armin:** **Solana Foundation Germany Grants via
Superteam Earn — bis $10k USDC, Ø $5,1k, ~1 Woche Antwortzeit**
(superteamde@gmail.com). Parallele Spur: Colosseum-Hackathon/Accelerator.
Kein aktives Oracle-/Tokenized-Equity-RFP — Weg ist das Open Proposal; die
strategische Passung ist maximal (solana.com/solutions/tokenization, eigener
Tokenized-Equities-Report, rwa.xyz-Stocks-Dashboard zeigt: Transparenz wird
priorisiert, aber **niemand liefert dort Referenzpreise**).

### Pitch-Entwurf (1 Seite): „Offene Equity-Referenzrate für tokenisierte Aktien auf Solana"

**Problem.** 95 % des On-Chain-Tokenized-Equity-Volumens läuft auf Solana
($10 Mrd. kumuliert), aber seit dem Pyth-Core-Upgrade (31.07.2026) liegen
US-Equity-Referenzkurse hinter $5.000–10.000/Monat; on-chain werden nur 16
von ~720 Underlyings live gepusht, ~680 haben gar keine Feeds (eigene,
reproduzierbare Vollscans). Folge: Niemand kann den fairen Wert von ~1.190
Token prüfen — gemessene Abweichungen bis −38 % in toten Pools bleiben
unsichtbar.

**Lösung.** Offene, kostenlose Equity Reference Rate **pro Token**
(fair = Referenzkurs × On-Chain-Scaled-UI-Multiplikator inkl. Pending-Splits)
+ Transparenz-Layer: ehrliche Staleness, Handelbarkeits-Ampel,
Multiplikator-Historie, Rechtsqualitäts-Register (Zertifikat vs.
Broker-Verwahrung/Backpack Securities vs. SPV inkl. Streitständen — gerade
für Pre-IPO: SpaceX, OpenAI, Anthropic). Alles Open Source.

**Warum wir.** Läuft bereits: Registry 1.190 Token, verifizierter
f64-Multiplikator-Decoder, On-Chain-Pyth-Pfad live, 7 publizierte
Messkampagnen (MEASUREMENTS.md, `npm run measure`).

**Meilensteine (~$50–60k / 6 Monate):**
M1 (~$15k): Freie öffentliche API + Open-Source-Release der Decoder/Clients.
M2 (~$20k): Long-Tail-Abdeckung + vollständiges Rechtsqualitäts-Register +
öffentliches Dashboard (Akzeptanz: ≥90 % der 183 mit Referenz oder explizitem
„kein Referenzkurs").
M3 (~$15–25k): On-Chain-Publishing der Rate + 3 Monate nachgewiesener Betrieb.

---

## 6. Strategische Optionen & Empfehlung

| Option | Aufwand | Risiko | Ertragslogik |
|---|---|---|---|
| **A. Terminal/API + offene Referenzrate** (Grant-Pfad) | Wochen (Maschine läuft) | niedrig | Grant + Pro-API-Abos; macht uns zum Standard |
| **B. Basis-/Funding-Analytics** gegen Pacifica/XYZ/Kraken-Perps | Wochen | niedrig | Differenzierungs-Feature im Terminal |
| **C. Index-Zulieferer** für eine kuratierte Venue (Pacifica! Adrena) | Verhandlung + Betrieb | mittel (Haftung) | Fee-Share/Lizenz; Muster Stork→Ostium |
| **D. Perp-DEX light** (cash-settled auf Underlyings, UNSER Index, konservativ: Ostium-Modell Overnight-Cap oder Kraken-Modell Wrapper-Index) | 6–10 Wochen Devnet | hoch (Oracle-Haftung, Gap-Risiko, Kapital für Gegenseite) | Trading-Fees; Spread-Märkte als Unikat |
| E. HIP-3-Deployer | $30M+ Stake | Slashing | — (ausgeschlossen) |

**Empfohlene Reihenfolge: A sofort (inkl. Superteam-Antrag) → B andocken →
C parallel anbahnen → D als eigenes Kapitel danach, auf A aufbauend.**
Begründung: A monetarisiert die vorhandene Maschine, finanziert sich
potenziell selbst (Grant), und ist die Voraussetzung für C und D sowieso —
jeder Perp-Pfad braucht genau diesen Index. D ohne A wäre ein Perp-DEX mit
demselben Orakel-Problem, an dem andere gerade $57M/$24M verloren haben.

---

## Nachtrag (01.09.2026): Quasar vs. Anchor & Meme-Perp-Landschaft

### Quasar — Verdikt: **Anchor nehmen**

Quasar (quasar-lang.com) ist keine eigene Sprache, sondern ein elegantes
Rust-Framework von Blueshift (zero-copy/no_std, Anchor-Ergonomie,
Pinocchio-nahe CU-Kosten). Aber Stand 09/2026: **6,5 Monate alt, KEIN
einziges Release** (v0.1.0 „in Vorbereitung", Installation per Git-Commit),
**KEIN Audit** („use at your own risk" im README), keine belegten
Mainnet-Programme, Bus-Faktor 1–2 Personen, keine Pyth-/Oracle-Guides, kein
Perp-/AMM-Beispiel, keine @coral-xyz/anchor-Client-Kompatibilität. Anchor ist
seit April 2026 stabil bei **v1.0** (LiteSVM/Surfpool-Testing integriert).
Für ein Programm, das einen USDC-Vault mit Liquidationen hält, im
5-Wochen-Fenster, mit vorhandener Anchor-Erfahrung und massiv besserer
KI-/Auditor-/Judge-Lesbarkeit: **Anchor, ohne schlechtes Gewissen.**
Roadmap-Notiz fürs Pitch-Deck: „Hot Paths später nach Quasar/Pinocchio
portieren" (Performance-Narrativ ohne Risiko). Achtung: Der
Startup-Fortune-Artikel über Quasar („40 % aller Contracts", „Exploits") ist
belegbar KI-Content-Farm-Müll — ignorieren.

### Meme-Perps — Verdikt: **nicht als Venue, höchstens als Risiko-Infrastruktur**

- **CEX-gelistete Memes (TRUMP, WIF, BONK, PENGU …) = Red Ocean:**
  Hyperliquid dominiert (TRUMP-Listing 3 h nach Token-Launch, $21 Mrd.
  24h-Volumen am Rekordtag), Pacifica führt Solana points-getrieben, Aster
  listet 537 Märkte, Velocity (Ex-Drift, $295M-Hack, Lazarus) relauncht Q3.
- **Long Tail (frische pump.fun-Token): Lücke existiert, aber aus gutem
  Grund.** Drei dokumentierte Multi-Millionen-Manipulationen beweisen das
  Kernproblem: JELLYJELLY (~$12M HLP-Schaden, Oracle manuell überschrieben),
  XPL-Pre-Launch ($46M Angreifer-Profit), POPCAT ($4,9M Bad Debt via
  Spoof-Wall — trotz CEX-Listing). Dünne DEX-Preise sind flash-loan-/
  intra-block-manipulierbar; das Vault-Modell bezahlt den toxischen Flow.
  Ehrliche Preise allein lösen das nicht — Adverse Selection ist das Problem.
- **Nachfrage schrumpft:** Meme-Caps −82 % vom ATH, pump.fun-Aktivität −80 %,
  Meme-Anteil am Solana-DEX-Volumen < 9,1 % — Kapital rotiert in
  Equity-Perps/Stables.
- **Und: Anatoly Yakovenkos „Percolator"** (permissionless Perp auf jeden
  SPL-Token in 60 s, Public Launch Ziel Q3/2026 nach Audit) attackiert genau
  diese Lücke mit Founder-Distribution — dagegen anzutreten ist aussichtslos.
- **Einzige unbesetzte Meme-Position für uns (Zukunftsoption, kein
  Hackathon-Thema):** B2B-Risiko-Layer — manipulationsresistente,
  impact-gewichtete Preisfeeds + Manipulierbarkeits-Scoring als Zulieferung
  für permissionless Deployer (Percolator-Slabs, HIP-3-Builder). Exakt
  unsere Motor-Kompetenz, und der Bedarf ist durch die 2025er-Vorfälle belegt.
- **Gegenprobe Equity-Nische:** HIP-3-OI wuchs in 7 Monaten von $790M auf
  $3,9 Mrd.; 7 der Top-10-HIP-3-Märkte sind Aktien/Rohstoffe — wachsende
  Nachfrage, lösbares Orakel-Problem (externer Referenzpreis existiert),
  konzentrierte Anbieterseite. Strukturell die bessere Wahl.
