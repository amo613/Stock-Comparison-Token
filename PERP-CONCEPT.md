# PERP-CONCEPT — Perps auf tokenisierte Aktien (Colosseum-Bauplan)

Adressat: Armin + Coding-Agent. Status: **Entwurf zur Freigabe** (nach
Armins Review wird dieses Dokument verbindlich im Stil von plan.md).
Erstellt am 01.09.2026 aus vier parallelen Design-Läufen (Programm, Orakel,
Risiko, UX/Fahrplan) auf Basis von PERPS-RESEARCH.md, MEASUREMENTS.md und
den Konventionen aus web3-equity-platform. Der Detailgrad ist absichtlich
hoch (Account-Bytes, Formeln, Edge-Case-Matrix) — das ist der A-Z-Plan.

## Fixe Produktentscheidungen (nicht neu verhandeln)

| # | Entscheidung |
|---|---|
| P1 | Colosseum-Hackathon 28.09.–02.11.2026. **Geändert 02.09.2026 (Armin, endgültig, nicht mehr nachfragen): Das Anchor-Programm startet SOFORT im Monorepo (`programs/perp`)** — Colosseum ist ein Startup-Wettbewerb, vorbestehende Arbeit ist üblich. Es wird durchgehend gebaut (Durchgang 1 Off-Chain-Fundament → Durchgang 2 Programm + Publisher → Durchgang 3 Handeln), nicht wochenweise. |
| P2 | **Anchor v1** (Quasar verworfen: kein Release, kein Audit — PERPS-RESEARCH Nachtrag) |
| P3 | **Peer-to-Pool**: ein globaler USDC-LP-Vault ist Gegenseite (JLP-Modell), kein Orderbuch, cash-settled |
| P4 | Drei Markttypen: **M1** Index-Perps auf Underlyings (Aktien + Gold/Silber), **M2** Konvergenz-Märkte auf die Abweichung Wrapper↔fair (Welt-Unikat), **M3** Pre-IPO (SPCX, ANTHROPIC; Composite-Index) |
| P5 | Hebel konservativ: M1 5x (Börse offen) / 2x (zu); M2/M3 2x — „das Anti-Liquidations-Perp" |
| P6 | Index = unsere Referenzrate (On-Chain-Pyth × Multiplikator; M2 aus impact-gewichteten 10k-Quotes, NIE Mid); jeder Indexpreis öffentlich herleitbar |
| P7 | Kein Meme-Venue, kein 100x, keine Limit-Orders; xStocks-Collateral = v2-Stretch |
| P8 | **Gold/Silber ab Tag 1 machbar** — eigene RPC-Messung: XAU/XAG (+XPT/XPD) on-chain live auf Shard 1, Alter < 1 min, conf 0,2–8,6 bp |

## Konsolidierung (K) — wo die Kapitel voneinander abwichen, gilt:

| # | Entscheidung | Begründung |
|---|---|---|
| K1 | **Parameterwerte: die Tabelle in Kapitel 3 (Risiko) ist die einzige Quelle der Zahlen** (Hebel, Margins, Fees, Caps). Abweichende „Vorschlags"-Zahlen in Kapitel 1 sind damit überschrieben (u. a. M3 = 2x; Maintenance 5 %/10 %/10 %; Fees 8/5/20 bp) | Ein Freiheitsgrad, eine Quelle; Kapitel 3 begründet jeden Wert einzeln |
| K2 | **Oracle-State liegt IM Market-Account** (Kapitel-1-Design); das separate `ssc-oracle`-Programm aus Kapitel 2 ist v2 (sobald der Index extern konsumiert wird). Die HÄRTUNGSREGELN aus Kapitel 2 (seq strikt +1, Sprung-Quarantäne über 3 konsistente Updates, Drift-Circuit-Breaker→Auto-Halt, Publish-Band, getrennte `publish_time`/`updated_at`, Phasen-Matrix, `publishers[3]`-Reserve) wandern 1:1 in die `publish_index`-Instruction | Ein Account weniger je Trade, Publish atomisch mit Borrow-Accrual/PnL-Mark; Härtung bleibt vollständig erhalten |
| K3 | **Insurance-Fund: JA** (Kapitel 3): eigenes PDA-Konto, Ziel 5 % TVL, gespeist aus 30 % Trading-Fees + 70 % Liquidations-Fees; Fee-Verteilung 50 % LP / 30 % Insurance / 20 % Treasury; Bad-Debt-Wasserfall: Positions-Margin → Insurance → Vault-NAV → Global-Settlement (Haircut NUR auf unrealisierte Gewinne, Prinzipal unantastbar). Kapitel 1 erhält dafür +1 Token-Account und das Fee-Routing | Ohne Fund bezahlt der LP jede Lücke direkt — schlechteres LP-Produkt |
| K4 | **Profit-Cap +300 % der Margin; Reserve (locked) = 3× Margin (M2: 2×)** — ersetzt die 100 %-Notional-Basis aus Kapitel 1; Utilization rechnet auf Reserven | Kapital-effizienter und die Max-Verbindlichkeit je Position bleibt exakt bekannt (JELLY-Lektion) |
| K5 | ~~LP-Withdraw: Request→Claim mit 24 h Delay~~ **Ersetzt durch E9 (02.09.2026):** 7-Tage-Sperre ab letzter Einzahlung, danach sofort abhebbar bis zum freien Kapital; Gate (U ≤ 85 %, kein Markt > 1 h frozen) bleibt | Sperre deckt Sniping, Gate deckt den Run — ohne zweite Wartefrist |
| K6 | **M2-Index-Pipeline kombiniert**: exec-Mid aus Buy+Sell-10k-Quotes (nie Mid) → Median über 3 Quote-Runden → EWMA 10 min → Clamp 250 bp/Update → Hard-Band ±2.500 bp; Quote-Ausfall: halten → conf aufweiten → Auto-Halt nach 300 s | Manipulationskosten ∝ echter Tiefe beider Seiten; JELLY/POPCAT-Vektor unwirtschaftlich |
| K7 | **M1-Index ist Total-Return-bereinigt**: `adjustment_factor_e6` je Markt deckt Splits UND ordentliche Dividenden (Pyth ist nachweislich NICHT splitbereinigt); `PAUSED_CA`-Fenster um Ex-Tage | Sonst planbare Ex-Tag-Arbitrage gegen den Vault; CF-Benchmarks-TR + unser Multiplikator sind die Blaupausen |

## Entscheidungspunkte (E) — ENTSCHIEDEN am 01./02.09.2026 mit Armin

| # | Frage | Entscheidung |
|---|---|---|
| E1 | **M1 am Wochenende?** | **M1 = 24/5**: Mo–Fr rund um die Uhr offen (nachts echte Pyth-Overnight-Preise — gemessen), **Sa/So hart zu** (kein Trade, auch kein Reduce-only: Schließen gegen den eingefrorenen Freitagskurs wäre eine Gratis-Option gegen den LP-Vault — z. B. Wochenend-News ⇒ alle shorten zum alten Preis ⇒ Vault zahlt am Montag jeden). **M2/M3 sind echt 24/7**, weil die Wrapper auf Solana durchgehend handeln und ihr Index sich damit bewegt. Kein Trade je ohne frischen Preis (Stale-Gate); M2 nur Ampel-liquide Wrapper. |
| E2 | **Bestehende 5x-Positionen vor Börsenschluss?** | **Positionen laufen über Nacht UND übers Wochenende unangetastet weiter** (nur Eröffnungs-Cap 5x/2x, kein Zwangs-Deleverage). Schließen ist jederzeit möglich, solange ein frischer Preis existiert (also 24/5); am Wochenende nicht (kein Preis). Schutz: Maintenance-Puffer + Earnings-Override 3x + Insurance-Fund + UI-Warnung „Position läuft ins Wochenende bei 5x — Gap-Risiko". **Stop-Loss/Take-Profit-Orders (Keeper-ausgeführt, 24/5) = v1.1 direkt nach dem Hackathon** — Armins „Auto-Verkaufen"-Wunsch, sauber als Order statt als Zwangs-Crank. |
| E3 | **Login & Wallet-Anbindung?** (02.09.2026) | **Privy ersetzt Clerk komplett.** Login per E-Mail-OTP, Google oder externem Solana-Wallet über das (gebrandete) Privy-Modal; wer kein Wallet hat, bekommt automatisch ein **embedded Solana-Wallet**. Der Private Key ist für den Nutzer einsehbar, aber NUR im Privy-Export-Fenster auf fremder Origin — die App sieht ihn nie (kein DOM, kein Netz). Traden = angemeldet sein. Reihenfolge: **Wallet-Anbindung zuerst bauen und testen, danach der restliche Fahrplan.** Details Kapitel 4 B.1/B.3. |
| E4 | **Fees auf Devnet — Server als Fee-Payer?** (02.09.2026) | **Nein.** Kein Co-Signing durch den Server (könnte größer werden als gedacht, und bei einer Mainnet-Migration wären wir weiter Payer). Stattdessen bekommt jedes Wallet **einmalig 0,25 SOL** vom Payer-Key (beim ersten Faucet-Klick bzw. Login/Verknüpfen), nachvollziehbar in einer Faucet-Tabelle. Der Nutzer zahlt seine Fees selbst. |
| E5 | **Test-USDC: eigener Mint oder Circle-Devnet-USDC?** (02.09.2026, schließt offene Frage 3 in Kapitel 4) | **Eigener Mint, zwingend.** Circles Devnet-Faucet gibt nur alle paar Stunden 20 USD — untauglich für Demo und Judges. Mint-Authority beim Worker-Key; Faucet-Knopf („Get test USDC") auf `/account` und im Trade-Panel, 10.000 USDC je Klick, Rate-Limit je Wallet + IP. |
| E7 | **LP-Beteiligung: Token oder Konto?** (02.09.2026) | **Ein Vault für alle Märkte (P3 bleibt). LP-Position = Programm-Konto (PDA je Wallet), KEIN SPL-Mint** — nicht übertragbar, kein Zweitmarkt, kein NAV-Sniping über Token-Handel. Ersetzt die LP-Mint-Entscheidung in Kapitel 1 (§ LpVault). Anteile intern als Zahl im Konto (`shares`), Anteilspreis = NAV / Anteile; Einzahlung kauft Anteile zum aktuellen Preis. Armin: „als Token wäre scheiße". |
| E8 | **Wie verdienen LPs sichtbar?** (02.09.2026) | **Zwei getrennte Ströme (GMX-Muster):** (a) Der LP-Anteil der Gebühren (50 % nach K3) geht in einen eigenen **Fee-Topf** und wird per **Akkumulator je Anteil** verteilt (Zähler „Fees je Anteil"; Anspruch = Anteile × (Zähler − Checkpoint); bei jeder Ein-/Auszahlung erst festschreiben, dann Anteile ändern) — **jederzeit abholbar, auch während der Sperre**, unabhängig von der Vault-Auslastung, weil der Fee-Topf nie Reserve für Trader ist. (b) Trader-PnL steckt im Anteilspreis, realisiert erst beim Abheben. **Keine Frühzeichner-Kurve** (gleiches Risiko je USDC ⇒ gleicher Ertrag je USDC). UI: drei Zahlen ehrlich — Einlage, aktueller Wert, abholbare Fees — plus 7-Tage-Rendite mit Vorzeichen; auf der Vault-Seite, im Profil (Portfolio neben den Positionen) und als kompakte Vault-Zeile im Trade-Panel der Asset-Seite. |
| E9 | **Sperrfrist LP-Kapital** (02.09.2026, ersetzt K5 und offene Frage 7) | **7 Tage Sperre ab der letzten Einzahlung** (Nachzahlung startet die Frist neu, HLP-Muster), danach **sofort abhebbar bis zum freien Kapital** (Auslastung ≤ 85 %, kein Markt > 1 h frozen). **Keine 24-h-Anmeldung** — die Sperre verhindert Sniping, das Gate verhindert den Run. Sperre gilt NUR für Vault-Einlagen, nie für Trader-Positionen. Parameter je Deployment: Devnet 5 min. Fees bleiben immer abholbar. |
| E6 | **Arbeitsweise Vorlauf** (02.09.2026) | Jeder Durchgang hinterlässt Tests, die seine Ergebnisse prüfen (Faucet, SOL-Grant, Signier-Roundtrip), damit der nächste Durchgang ohne manuellen Zwischenschritt starten kann. Manuelle Checkpoints mit Armins Wallet: nach der ersten signierten Devnet-Transaktion, nach dem ersten Trade, vor der Abgabe. Privy-Konfiguration muss im Code auf Devnet stehen (`config.solana.rpcs['solana:devnet']` + `chain`-Parameter beim Signieren; Referenz: web3-equity-platform). |

Alles Weitere: vier Kapitel unten, je mit „Entscheidungen"-Protokoll und
„Offene Fragen" am Kapitelende.

### Umsetzungsstand (02.09.2026, Durchgang 1 + 2)

- **Programm `programs/perp` gebaut** (Anchor 1.1.2/Agave 3.1.10, Program ID `AnAtru5XHKkauLQj2zgFxX9X26UK8wgFtj3eX1g7DQR1`): Admin (init_config, init_lp_vault, create_market, update_market_params, set_market_status, update_config, accept_admin), Oracle (publish_index als Batch mit seq/Band/Skew/Drift-Halt), LP (deposit_lp, withdraw_lp, claim_lp_fees nach E7–E9), Trader (open/close_position, add/remove_collateral), Keeper (liquidate permissionless mit Bad-Debt-Wasserfall). **Settlement (`initiate_settlement`, `force_settle_position`) und `WithdrawRequest` (1.5) entfallen bzw. folgen in Durchgang 3** — K5 ist durch E9 ersetzt, 1.5 ist gestrichen.
- **Abweichungen gegenüber Kapitel 1, bewusst:** Borrow-Rate on-chain linear in der Auslastung (200 cbps/h bei 100 % = Kink-Endpunkt; Kink-Modell = Upgrade-Pfad), Reserve = ⌈Collateral × reserve_bps⌉ bei jeder Collateral-Änderung neu (K4), Withdraw-Fee 10 bp bleibt als `owned` im Vault (K1), Liquidation zum Index ohne Impact.
- **Tests:** LiteSVM-Suite `tests/perp/perp.test.ts` (Bootstrap → Gates → LP → Trades → Liquidation → Bad Debt → Withdraw, Invarianten §5.3 nach jedem Schritt) + Rust-Unit-Tests; `npm run check` enthält sie. Runbook: `DEPLOY.md`.
- **Publisher:** `apps/worker/src/oracle/` (LoopDef, Kapitel 2 §2 — Tick 10 s, Batch ≤ 12, Gap-Staging 90 % des Bands, Heartbeat 30 s nur in Handelssessions, skipPreflight + Status-Polling, Chain = einzige seq-Wahrheit). Env-Namen abweichend von Kapitel 2 §5: `SOLANA_DEVNET_RPC_URL`, `SOLANA_PAYER_SECRET_KEY` (ein Devnet-Key für Admin/Oracle/Faucet — vor Mainnet trennen).
- **Durchgang 3 gebaut (03.09.2026):** (1) `POST /api/perp/tx` baut unsignierte Programm-Transaktionen (open/close/add_collateral/remove_collateral/lp_deposit/lp_withdraw/lp_claim, Zod, e6-Strings), `GET /api/perp/state`, `GET /api/perp/positions`; Signieren als Methode auf dem Privy-Dienst (`signTransaction`, DESIGN.md Regel 8), `/api/tx/execute` sendet + Polling. (2) **Trade-Panel** (A.1/A.3) rechts auf der Asset-Seite für M1/M3: Side, Einsatz, Hebel je Session, Entry/Liquidation/Fee/Max-Verlust VOR dem Klick aus `shared/perp/math` (Programm-Formeln, gegen die LiteSVM-Handzahlen getestet), Live-Index vom `perp:`-Kanal, Pre-IPO-Gate, Faucet-Hinweis, Inline-Bestätigung. (3) **/positions** (A.4): Live-PnL, Liquidationsabstand, Close und Nachschuss inline. (4) **/vault** (A.5): NAV, Anteilspreis, Auslastung, Einlage/Wert/abholbare Fees, Deposit/Withdraw/Claim. (5) **Keeper-Loop** im Worker (permissionless, nur in Handelssessions mit frischem Index). (6) **Programm-Nachträge Kapitel 3:** Netto-Skew-Cap (`max_skew_bps`, 0 = aus), Vorsichtsmodus (Insurance < 1 % TVL ⇒ Caps halbiert), Open-Fee-Floor 0,10 USDC, Keeper-Floor 1 USDC, `initiate_settlement` + `force_settle_position` (§6.4). Devnet: Vault mit 100.000 Protokoll-USDC geseedet (`scripts/perp-seed-vault.ts`).
- **Durchgang 3 vervollständigt (03.09.2026, Armin: „setz das alles um"):** (7) **M2-Konvergenz-Panel (A.2)** — Ghost-Button `⇄ trade` direkt an der Spread-Zahl liquider Wrapper mit Markt, Klick klappt die Zeile in dasselbe Trade-Panel (Variante `inline`, bp-Sprache, „On convergence (→0) / On widening" nach Vorzeichen vorbelegt, Pflichtzeile „If −567 → 0 bp: ≈ +x %"), Deep-Link `/asset/<ticker>?convergence=<symbol>`; Positions- und Historie-Zeilen zeigen M2 in bp. (8) **Historie** — `perp_fill` aus den Programm-Events der bestätigten Tx (`shared/perp/fills.ts`, Web nach jeder Nutzer-Tx in `/api/tx/execute`, Keeper nach Liquidationen), Tabelle unter den Positionen mit Tx-Links und „liquidated"-Badge; LiteSVM prüft den Decoder gegen dieselben Handzahlen. (9) **Vault-Historie** — `perp_vault_snapshot` alle 5 min (Worker-Loop), NAV-/Anteilspreis-Chart (liveline), **7d-APR nur aus LP-Fees** (E8-Akkumulator + Borrow, keine Penalties; unter 1 Tag Historie ehrlich „—"), Fee-Herkunft je Markt und Art. (10) **Earnings-Override (Kapitel 3 Regel 9)** — Programm: `override_initial_margin_bps`/`override_until_ts` aus dem Market-Padding, Ix `set_leverage_override` nur für die Oracle-Authority und nur senkend, `open_position`/`remove_collateral` rechnen mit max(Session, Override); Worker `perp-earnings` liest den Finnhub-Kalender (6 h Cache) und setzt im Fenster T−1 15:00 ET → T+1 10:00 ET 3× (3333 bp), ETFs ohne Termine bleiben unberührt; Panel zeigt das Fenster, Chips über dem Cap sind gesperrt. (11) `/methodology/<markt>` — Formel, Quellen, Takt, Stale-Regeln, Band, On-Chain-Parameter, letzte Rohticks, API-Link; von Panel, Positionen und `/methodology` verlinkt. (12) Übersichts-Marker `⇄` je Underlying mit Markt, an der Spread-Zelle als Deep-Link ins Konvergenz-Panel (A.7). (13) Panel-Fix: am Hebel-Cap wird die Größe so gewählt, dass die Margin-Prüfung MIT Fee und Impact hält (vorher scheiterte „5×"/„2×" immer). Events `PositionLiquidated`/`PositionSettled` tragen jetzt `size_units`/`pnl`. Migration `drizzle/0006_perp_history.sql` auf Neon, Programm-Upgrade Slot 492520136. **Review-Nachtrag (CodeRabbit, 03.09.):** Fill-Nachlese-Loop `perp-fills` (Collateral-Vault-Signaturen, 2 min) macht die Historie unabhängig von Web-/Keeper-Fehlern; Panel prüft OI-, Skew- und Auslastungs-Cap vorab (`checkCaps`, Vorsichtsmodus inklusive); Positionsliste lädt ALLE Märkte (auch paused/Settlement); Config-Cache 60 s statt unbegrenzt; Timeout-Text sagt „kann noch landen" statt „nichts passiert"; Keeper-ATA-Anlage mit Retry statt Worker-Absturz; Earnings-Loop isoliert Fehler je Markt; `sharesForDeposit` liefert null bei NAV ≤ 0; PnL-Summe zeigt „—", wenn ein Index fehlt. **Armins Prod-Test 03.09. abends:** (a) Treasury war das Payer-ATA, Armins Solflare IST der Payer ⇒ Opens scheiterten mit Anchor 2040 (`trader_usdc == treasury_usdc`); Treasury per `update_config` auf das ATA des Config-PDA gelegt, Bootstrap-Default geändert. (b) Ein Open verschmilzt on-chain mit der Position derselben Seite — die Vorschau prüfte nur die Order, das Programm die Summe (Max 2.500 $ ⇒ „PositionTooLarge" schon bei +100 $ auf einen 2.499-$-Long). Vorschau rechnet jetzt auf der verschmolzenen Position (`openMargin`/`checkOpen(existing)`), zeigt „Existing … → total (max)" und die Liquidation der Gesamtposition. (c) SPCX-Drift-Halt 14:20 UTC (+5,8 % gegen den Stundenanker, Limit 300 bp): der Breaker aus Kapitel 3 hat wie vorgesehen pausiert; Reaktivierung per `--activate`; Panel-Text unterscheidet Drift-Halt/Pause/Settlement. (d) Privy-Bestätigungsfenster zeigt das SOL-Guthaben des embedded Wallets in USD („25,60 $"), nicht den Orderbetrag — Privy-UI, kein Fehler unsererseits; Alternative `showWalletUIs: false` (Panel = Bestätigung) offen. (e) Embedded-Wallet-Signieren hängt intermittierend (Reload hilft) — Hypothese Doppel-Provider/Iframe-Handshake, Umbau auf EINEN Provider + Signier-Timeout wartet auf Armins Go.
- **Entscheidungen Armin 03.09.2026 (abends):** (1) **SpaceX ist börsennotiert** (Finnhub: Space Exploration Technologies Corp, NASDAQ, IPO 12.06.2026, Ticker SPCX) — P4/M3 waren für SPCX veraltet. Umgesetzt: `underlying.is_pre_ipo = false`, Backpack-SPCX-Token = spot (Classifier-Sonderregel entfernt), **neuer M1-Markt 7 „SPCX"** auf die Referenzrate und **M2-Markt 14 „CV-SPCXX"** auf SPCXx; der Composite-Markt 21 heißt jetzt `SPCX-COMPOSITE` und ist pausiert (keine Positionen, bleibt als Historie). M3 bleibt für echte Pre-IPO-Namen (Kandidat ANTHROPIC). (2) **Drift-Halt öffnet automatisch**, sobald der Off-Chain-Index 15 Minuten stabil war (Worker-Loop `perp-reopen`: Ticks der letzten 15 min alle `open`, jüngster ≤ 2 min alt, Spanne ≤ Drift-Limit; nur Märkte, die laut DB aktiv sein sollen — Operator-Pausen laufen über den DB-Status). Devnet: Payer = Admin sendet `set_market_status`; Mainnet-Multisig bekommt nur die Meldung. Armin: „später über Orderbuch reden, damit es das gar nicht braucht". (3) Versicherung NICHT künstlich anfüttern — Vorsichtsmodus (Caps halbiert) auf Devnet akzeptiert. (4) Max je Position bleibt: M1 2.500 $, M2 1.000 $, M3 1.500 $. (5) Login-Umbau ausdrücklich später.
- **04.09.2026 — Datenbank-Umzug:** Neon hat das Transfer-Limit des Free-Plans (5 GB) gerissen und jede Verbindung gesperrt, auch den Dump. Entscheidung Armin: **TimescaleDB als eigener Railway-Dienst (`timescale`, Apache-2-Image), Schema per Migrationen neu, ohne die alten Daten.** Verkehr zwischen den Diensten läuft im privaten Railway-Netz ohne Egress — das Transfer-Problem entfällt strukturell. Client: node-postgres-Pool über `DATABASE_URL`. Was zurückkommt: Katalog (Discovery), Preise, Index-Ticks, Fills (Nachlese von der Chain); verloren: Preis-Historie vor dem Umzug. Runbook: DEPLOY.md „Datenbank auf Railway". **Noch offen:** Wallet-Login-Umbau (Kapitel 4 Frage 11), Stop-Loss/Take-Profit (v1.1), APR erst nach einem Tag Snapshots sichtbar.
- **Login-Stand (03.09.2026):** Google/Email über das Privy-Modal, OAuth-Rücksprung wird vom Sign-in-Button abgeschlossen. Wallet-Login (Phantom/Solflare) läuft über Privys Modal; nach einem gescheiterten Versuch trennt die Brücke die externen Wallets, damit der nächste Klick das in Phantom aktive Konto verbindet. **Bekannte Einschränkung:** ein Kontowechsel in Phantom, während das Privy-Modal offen ist, greift nicht live — Modal schließen, erneut klicken. **Geplant, bewusst NICHT jetzt (Armin, 03.09.2026): Wallet-Login später als eigener Pfad umsetzen** — Privy headless (`useConnectWallet` + `useLoginWithSiws`: Nachricht für das tatsächlich verbundene Konto, Reaktion auf Phantoms `accountChanged`/Wallet-Standard `change` mit Reconnect und neuer Signatur), eigener „Connect wallet"-Knopf neben „Sign in", Privy-Modal nur noch für Email/Google. Erst nach dem Kern von Durchgang 3.

---

# Kapitel: Das Anchor-Programm `perp`

Arbeitstitel `perp`, Verzeichnis `programs/perp/` (neuer Anchor-v1-Workspace im bestehenden Monorepo). Konventionen 1:1 aus `creator-market-v2` übernommen: eine Datei pro Instruction unter `instructions/{admin,oracle,user,keeper}/`, zentrale `state.rs`/`errors.rs`/`events.rs`/`constants.rs`, PDA-Seeds als Konstanten, `require!`-Guards mit eigenem `#[error_code]`-Enum, `checked_*`-Math überall, manuelle `LEN`-Berechnung mit Byte-Kommentar pro Feld und explizitem Padding für spätere Felder (kein `InitSpace`-Makro — Armins Stil ist die auditierbare Handrechnung).

Architektur in einem Satz: **Peer-to-Pool, cash-settled in USDC. Ein globaler LP-Vault (JLP-Modell) ist Gegenseite aller Märkte; Ausführung zum eigenen On-Chain-Index (Push-Oracle vom bestehenden Worker) plus Price-Impact gegen den Vault; Halte-Kosten als utilization-basierte Borrow-Fee über einen kumulativen Index (Lending-Muster, wie Jupiter Perps — kein Funding zwischen Long und Short).** Kein Orderbuch, kein Matching, keine Limit-Orders.

---

## 0. Fixed-Point-Festlegung (gilt für ALLES Folgende)

| Größe | Typ | Skala | Bedeutung |
|---|---|---|---|
| USDC-Beträge | `u64` | 1e6 (6 Decimals) | Collateral, Fees, Notional, NAV — alles in Mikro-USDC |
| Preis `P` | `u64` | `PRICE_SCALE = 1e6` | M1/M3: Mikro-USD je Einheit. M2: Mikro-Indexpunkte (s. §6) |
| Positionsgröße `S` | `u64` | `SIZE_SCALE = 1e6` | Mikro-Einheiten (1 Einheit = 1 Aktie bzw. 1 Index-Einheit) |
| bp-Werte | `u16`/`u64` | `BPS = 10_000` | Fees, Margins, Caps, Impact |
| Borrow-Index | `u128` | `RATE_SCALE = 1e12` | kumulativer Zins-Index (Lending-Muster) |
| Zwischenrechnungen | `u128` / `i128` | — | JEDE Multiplikation vor Division |

**Warum 1e6 statt 1e8 für Preise:** (a) EINE Skala für USDC, Preis und Größe eliminiert die häufigste Fixed-Point-Fehlerklasse (vergessene Umskalierung); Notional = `S × P / 1e6` landet direkt in Mikro-USDC. (b) Präzisionsverlust beim Runterrunden von Pyth-1e8 auf 1e6 ist ≤ 0,005 bp auf eine 100-$-Aktie — zwei Größenordnungen unter unserem kleinsten Fee-Parameter. (c) u64-Headroom: 1e6-Preise erlauben Preise bis ~18 Billionen μUSD; u128-Zwischenprodukte (S×P ≤ ~1e38-sicher) bleiben komfortabel. Der Worker rundet beim Publish einmal (Richtung: banker's rounding egal, da vor jeder Ausführung ohnehin Impact/Fees wirken).

Grundformeln (immer u128/i128 intern, Ergebnis checked in Zieltyp):

```
notional(S, P)      = S × P / SIZE_SCALE                      [μUSDC]
wert_long_floor     = ⌊S × P / 1e6⌋        wert_long_ceil = ⌈…⌉
pnl_long  (i128)    = wert_floor(S, P_now) − cost_usd
pnl_short (i128)    = cost_usd − wert_ceil(S, P_now)
```

Positionen speichern **`size_units` + `cost_usd`** (Kostenbasis in μUSDC statt Durchschnitts-Entry-Preis). Das eliminiert Avg-Entry-Rundungsdrift bei Increases vollständig; der Entry-Preis wird nur für Events abgeleitet (`cost×1e6/size`).

---

## 1. Account-Modell (a)

Alle Accounts: Anchor-Diskriminator **8 Bytes**. Seeds als Konstanten in `constants.rs`.

### 1.1 `Config` — PDA `[b"config"]`

| Feld | Typ | Bytes | Kommentar |
|---|---|---|---|
| `admin` | `Pubkey` | 32 | Cold-Key; alle Admin-Ixs prüfen `admin == signer` (creator-market-Regel 9) |
| `pending_admin` | `Pubkey` | 32 | 2-Step-Transfer; `Pubkey::default()` = keiner |
| `oracle_authority` | `Pubkey` | 32 | Hot-Key des Workers — NUR `publish_index`. Getrennt vom Admin (Ostium-Lektion: kompromittierter Publisher-Key darf keine Params ändern können) |
| `keeper_authority` | `Pubkey` | 32 | für `initiate_settlement`-Vorschläge o. Ä. reserviert; `liquidate`/`force_settle` sind permissionless |
| `usdc_mint` | `Pubkey` | 32 | fixiert bei Init (Devnet/Mainnet-USDC) |
| `treasury_usdc` | `Pubkey` | 32 | Protokoll-Fee-Ziel (USDC-ATA), in Ixs per constraint gepinnt |
| `protocol_fee_share_bps` | `u16` | 2 | Anteil der Trading-/Liq-Fees an Treasury (Vorschlag 2000 = 20 %; Rest → LP) |
| `paused` | `bool` | 1 | globaler Not-Aus (SK-Hynix-Hebel) |
| `bump` | `u8` | 1 | |
| `_padding` | `[u8;68]` | 68 | Zukunft |

`LEN = 8 + 196 + 68 = 272`

### 1.2 `LpVault` — PDA `[b"lp_vault"]`

Ein globaler Vault für alle Märkte (Produktentscheidung, JLP-Modell). ~~LP-Anteile als eigener SPL-Mint~~ **Geändert durch E7/E8/E9 (02.09.2026): LP-Anteile leben als `shares` in einem Programm-Konto je Wallet (`LpPosition`-PDA, unten), kein SPL-Mint, kein Escrow, kein Withdraw-Request; Fee-Anteil der LPs in eigenem Fee-Topf mit Akkumulator je Anteil (jederzeit abholbar), Trader-PnL im Anteilspreis; Sperre ab letzter Einzahlung, danach sofort abhebbar bis zum freien Kapital.** Die Share-Mathematik (NAV / Anteile) bleibt unverändert. Vier Token-Accounts (Owner = LpVault-PDA):

- `[b"vault_liquidity"]` — LP-Kapital + realisierte Erträge (die „Gegenseite")
- `[b"vault_collateral"]` — Summe allen Positions-Collaterals (strikt getrennt, Invariante I2 unten)
- `[b"vault_insurance"]` — Versicherungsfonds (K3)
- `[b"vault_fees"]` — abholbare LP-Fees (E8)

Stand der Implementierung (`programs/perp/src/state.rs`):

| Feld | Typ | Bytes | Kommentar |
|---|---|---|---|
| `liquidity_vault` | `Pubkey` | 32 | Adresse gepinnt für constraints |
| `collateral_vault` | `Pubkey` | 32 | |
| `insurance_vault` | `Pubkey` | 32 | |
| `fee_vault` | `Pubkey` | 32 | |
| `owned_liquidity_usd` | `u64` | 8 | **Buchwert** des LP-Kapitals (nicht Token-Balance! → Donation-/Inflation-Attacke wirkungslos, Spenden sind einfach totes Guthaben) |
| `total_locked_usd` | `u64` | 8 | Σ reservierte Max-Payouts aller offenen Positionen (K4) |
| `traders_pnl_cache` | `i128` | 16 | Σ `market.marked_pnl` — unrealisierter Trader-PnL, gepflegt von publish/open/close/liquidate (§4.7) |
| `total_shares` | `u64` | 8 | Σ `LpPosition.shares` (E7) |
| `fee_pool_usd` | `u64` | 8 | Buchwert im `vault_fees` (E8) |
| `acc_fee_per_share` | `u128` | 16 | Akkumulator „Fees je Anteil" × 1e12, nie dekrementiert (E8) |
| `insurance_usd` | `u64` | 8 | Buchwert im `vault_insurance` (K3) |
| `lock_seconds` | `u32` | 4 | Sperre ab letzter Einzahlung (E9): Devnet 300, Mainnet 7 d |
| `max_utilization_open_bps` | `u16` | 2 | Opens nur bis Σ Reserven/TVL ≤ 70 % (Kapitel 3) |
| `max_utilization_withdraw_bps` | `u16` | 2 | Abheben nur, wenn danach ≤ 85 % (E9) |
| `min_deposit_usd` | `u64` | 8 | 10 USDC; Erst-Deposit min. 100 USDC (Guard in Ix) |
| `cum_fees_usd` | `u64` | 8 | Info: lebenszeitliche Fee-Einnahmen (saturating) |
| `cum_borrow_fees_usd` | `u64` | 8 | Info |
| `bump` | `u8` | 1 | |
| `_padding` | `[u8;39]` | 39 | |

`LEN = 8 + 225 + 39 = 272`. Keine Deposit-Fee; Withdraw-Fee 10 bp bleibt als `owned` im Vault (K1).

#### `LpPosition` — PDA `[b"lp_position", owner.key()]` (E7)

| Feld | Typ | Bytes | Kommentar |
|---|---|---|---|
| `owner` | `Pubkey` | 32 | |
| `shares` | `u64` | 8 | Anteile (kein Token) |
| `principal_usd` | `u64` | 8 | Info: Σ Einzahlungen − anteilige Auszahlungen |
| `fee_checkpoint` | `u128` | 16 | `acc_fee_per_share` beim letzten Settle (E8) |
| `fees_claimed_usd` | `u64` | 8 | Info |
| `unlock_ts` | `i64` | 8 | frühestes Abheben (E9) |
| `bump` | `u8` | 1 | |
| `_padding` | `[u8;31]` | 31 | |

`LEN = 8 + 81 + 31 = 120`

### 1.3 `Market` — PDA `[b"market", market_id.to_le_bytes()]` (`market_id: u16`)

Ein Account je Markt (~16 M1 + 43 M2 + 2–3 M3 ≈ 60 Stück). **Der Oracle-State liegt IM Market-Account** (kein separater `PriceFeed`-Account): spart pro Trade einen Account, eine Deserialisierung und eine Konsistenzprüfung; der Publish schreibt ohnehin atomisch Preis + Borrow-Accrual + PnL-Mark in denselben Account.

| Feld | Typ | Bytes | Kommentar |
|---|---|---|---|
| `market_id` | `u16` | 2 | Seed-Bestandteil |
| `symbol` | `[u8;12]` | 12 | z. B. `"TSLA"`, `"CV-TSLAX"` (M2), `"SPCX"` — nur Anzeige/Logs |
| `market_type` | `u8` | 1 | 1=M1 Index-Perp, 2=M2 Konvergenz, 3=M3 Pre-IPO |
| `status` | `u8` | 1 | 0=Active, 1=ReduceOnly, 2=Paused, 3=Settlement |
| `session` | `u8` | 1 | 0=Börse offen, 1=zu — vom Publisher gesetzt, steuert Initial-Margin-Regime (5x/2x) |
| `quality` | `u8` | 1 | Bitflags vom Publisher: b0 `fair_stale`, b1 `ampel_degraded`, b2 `wide_conf` — Anzeige/Guards |
| `bump` | `u8` | 1 | |
| `initial_margin_open_bps` | `u16` | 2 | M1: 2000 (=5x) |
| `initial_margin_closed_bps` | `u16` | 2 | M1: 5000 (=2x); M2: beide 5000; M3: beide 3334 (3x) bzw. 5000 |
| `maintenance_margin_bps` | `u16` | 2 | M1: 750 · M2: 1000 · M3: 1500 (Vorschläge) |
| `open_fee_bps` | `u16` | 2 | M1: 8 · M2: 3 · M3: 30 |
| `close_fee_bps` | `u16` | 2 | wie open |
| `liq_fee_bps` | `u16` | 2 | M1: 100 · M2: 50 · M3: 200 — vom Rest-Equity |
| `liq_keeper_share_bps` | `u16` | 2 | 3000 = 30 % der Liq-Fee an den Caller |
| `payout_cap_bps` | `u16` | 2 | Max-Profit als bp des Entry-Notionals → `locked` (M1/M3: 10000, M2: 2000). JELLY-Lektion: Vault-Payout ist IMMER gedeckelt |
| `max_oi_share_bps` | `u16` | 2 | OI-Cap je Seite **relativ zum Vault**: `cost_seite ≤ owned × share` (M1: 1000, M2: 200, M3: 300) |
| `max_impact_bps` | `u16` | 2 | Impact-Deckel; darüber Reject (M1: 50, M2: 30, M3: 150) |
| `max_index_age_sec` | `u16` | 2 | Staleness-Gate für JEDE Ausführung (M1: 30, M2: 60, M3: 120) |
| `max_index_change_bps` | `u16` | 2 | Band je Publish (M1: 100, M2: 200, M3: 100) — SK-Hynix-Guard |
| `borrow_rate_hr_cbps` | `u32` | 4 | Stundenrate bei 100 % Utilization in **Centi-bp** (M1: 120 = 1,2 bp/h, M2: 60, M3: 300) |
| `impact_scalar_usd` | `u64` | 8 | μUSDC Notional je 1 bp Impact (M1: 20_000e6, M2: 5_000e6, M3: 2_000e6) |
| `min_position_usd` | `u64` | 8 | 10e6 |
| `max_position_usd` | `u64` | 8 | absoluter Deckel je Position (M1: 25_000e6 …) |
| `min_collateral_usd` | `u64` | 8 | 5e6 (Dust-Guard) |
| `split_factor_e6` | `u64` | 8 | Kontinuitätsfaktor für Corporate Actions (§5.6), Start 1e6 |
| `index_price` | `u64` | 8 | letzter publizierter Index (PRICE_SCALE) |
| `index_ts` | `i64` | 8 | Publish-Zeit (nicht Datenzeit) |
| `settlement_price` | `u64` | 8 | nur Status=Settlement |
| `settle_after_ts` | `i64` | 8 | ab dann `force_settle_position` permissionless |
| `long_units` | `u64` | 8 | Σ size aller Longs |
| `long_cost_usd` | `u64` | 8 | Σ cost aller Longs (= Long-OI in Entry-Notional) |
| `short_units` | `u64` | 8 | |
| `short_cost_usd` | `u64` | 8 | |
| `locked_usd` | `u64` | 8 | Σ locked dieses Markts |
| `marked_pnl` | `i64` | 8 | Trader-PnL dieses Markts bei letzter Markierung (§4.7); positiv geclampt auf `locked_usd` |
| `cum_borrow_index` | `u128` | 16 | kumulativer Borrow-Index, RATE_SCALE |
| `last_accrual_ts` | `i64` | 8 | |
| `_padding` | `[u8;65]` | 65 | |

`LEN = 8 + 191 + 65 = 264`

### 1.4 `Position` — PDA `[b"position", market.key(), owner.key(), [side]]`

Isolierte Margin, eine Position je (Owner, Markt, Seite); beidseitig gleichzeitig erlaubt. `side: u8` 1=Long, 2=Short.

| Feld | Typ | Bytes | Kommentar |
|---|---|---|---|
| `owner` | `Pubkey` | 32 | |
| `market` | `Pubkey` | 32 | Cross-Validierung |
| `side` | `u8` | 1 | |
| `bump` | `u8` | 1 | |
| `size_units` | `u64` | 8 | SIZE_SCALE |
| `cost_usd` | `u64` | 8 | Kostenbasis (Entry-Notional zu Exec-Preisen, Rundung §7) |
| `collateral_usd` | `u64` | 8 | nach Fees; liegt physisch im `vault_collateral` |
| `locked_usd` | `u64` | 8 | reservierter Max-Payout = `⌈cost × payout_cap/10^4⌉` |
| `borrow_snapshot` | `u128` | 16 | `cum_borrow_index` bei letzter Berührung (Jupiter-Muster `cumulativeInterestSnapshot`) |
| `opened_ts` | `i64` | 8 | |
| `last_ts` | `i64` | 8 | |
| `_padding` | `[u8;30]` | 30 | |

`LEN = 8 + 160 = 168`

### 1.5 ~~`WithdrawRequest`~~ — gestrichen (E9, 02.09.2026)

Kein Request/Claim-Konto mehr: Abheben ist nach Ablauf von `LpPosition.unlock_ts` sofort möglich, begrenzt durch freies Kapital und `max_utilization_withdraw_bps` (`withdraw_lp`). Die Sperre ab letzter Einzahlung ersetzt den Delay als Sniping-Schutz.

### 1.6 `CollateralAccount` (Stretch, NICHT v1)

xStocks als Collateral (fair × Haircut) braucht: je Position ein Token-Vault pro Collateral-Mint, Bewertung `collateral_value = balance × fair_token_price × haircut_bps/10^4` mit fair aus dem zugehörigen M1/M2-Markt-Index, plus Liquidations-Verwertung (Verkauf gegen Vault zum Index minus Abschlag). Bewusst v2: verdoppelt die Liquidationslogik. In v1 nur Feld-Reserven via `_padding`.

---

## 2. Instructions (b)

Notation Accounts-Tabellen: **S** = Signer, **M** = mut. `config` immer `seeds=[CONFIG_SEED], bump=config.bump`; `market` immer `seeds=[MARKET_SEED, &market.market_id.to_le_bytes()], bump=market.bump`. Alle User/Keeper-Ixs: `require!(!config.paused, PerpError::Paused)`.

### 2.1 Admin

#### `init_config(protocol_fee_share_bps: u16)`
| Account | S | M | Constraint |
|---|---|---|---|
| `admin` | ✓ | ✓ | Payer |
| `config` | | ✓ | `init`, Space 272, Seeds `[b"config"]` |
| `usdc_mint` | | | Mint-Account |
| `treasury_usdc` | | | Token-Account, `mint == usdc_mint` |
| `system_program` | | | |

Ablauf: (1) `require!(protocol_fee_share_bps <= 10_000, InvalidParam)` (2) Felder setzen, `oracle_authority`/`keeper_authority` = admin (später via `update_config` rotieren), `paused = false`. Event `ConfigInitialized`.

#### `init_lp_vault(params: LpVaultParams)`
| Account | S | M | Constraint |
|---|---|---|---|
| `admin` | ✓ | ✓ | `config.admin == admin` |
| `config` | | | |
| `lp_vault` | | ✓ | `init`, 272, `[b"lp_vault"]` |
| `lp_mint` | | ✓ | `init`, Mint 6 Decimals, authority = lp_vault-PDA, `[b"lp_mint"]` |
| `liquidity_vault` | | ✓ | `init`, TokenAccount(usdc, authority=lp_vault), `[b"vault_liquidity"]` |
| `collateral_vault` | | ✓ | `init`, dito, `[b"vault_collateral"]` |
| `lp_escrow` | | ✓ | `init`, TokenAccount(lp_mint, authority=lp_vault), `[b"lp_escrow"]` |
| `usdc_mint`, `token_program`, `system_program`, `rent` | | | |

Guards: Fee-/Delay-Params in Grenzen (`deposit/withdraw_fee ≤ 500`, `max_utilization ≤ 9000`, `withdraw_delay ≤ 86_400`). Event `LpVaultInitialized`.

#### `create_market(market_id: u16, symbol: [u8;12], market_type: u8, params: MarketParams)`
Accounts: `admin` (S,M), `config`, `market` (`init`, 264), `system_program`.
Ablauf: (1) `market_type ∈ {1,2,3}` (2) alle Params validieren: Margins `initial ≥ maintenance + 250`, `maintenance ≥ 100`, Fees ≤ 500 bp, `payout_cap ≤ 10_000` (M2 ≤ 5000), `max_oi_share ≤ 2000`, `impact_scalar > 0`, `max_index_age ∈ [5, 3600]` (3) `split_factor_e6 = 1e6`, Aggregate 0, `status = Paused` (Markt startet pausiert; erst nach erstem Publish + Admin-Freigabe aktiv) (4) Event `MarketCreated`.

#### `update_market_params(p: MarketParamsUpdate /* alle Felder Option<_> */)`
Accounts: `admin` (S), `config`, `market` (M). Wie `update_params` in creator-market-v2: nur gesetzte Options anwenden, jede mit derselben Validierung wie `create_market`. Margin-/Fee-Änderungen wirken nur auf künftige Checks (Positionen sind durch Maintenance-Check ohnehin live bewertet). `split_factor_e6`-Update NUR hier, mit Band: neuer Faktor ∈ [alt/25, alt×25] (deckt 1:20-Splits), Event `SplitFactorUpdated` separat. Event `MarketParamsUpdated`.

#### `set_market_status(status: u8)`
Accounts: `admin` (S), `config`, `market` (M). `status ∈ {Active, ReduceOnly, Paused}` — Settlement NICHT hier (eigene Ix). Guard: aus `Settlement` gibt es kein Zurück (`require!(market.status != Settlement)`). Aktivierung verlangt `index_ts > 0` (mindestens ein Publish). Event `MarketStatusChanged`.

#### `initiate_settlement(settlement_price: u64, settle_after_ts: i64)`
Accounts: `admin` (S), `config`, `lp_vault` (M), `market` (M).
Ablauf: (1) `require!(market.status != Settlement)` (2) **Band-Guard gegen Admin-Willkür:** `|settlement_price − market.index_price| ≤ market.index_price × 500/10^4` (±5 %; Wert final zu kalibrieren) — der Settlement-Preis muss nahe am letzten ehrlichen Index liegen (Worker liefert dafür den 30-min-TWAP) (3) `settle_after_ts ≥ now + 24h` (Grace für Selbst-Close) (4) Borrow-Accrual final durchführen, dann Borrow-Index einfrieren (`borrow_rate` wirkt nicht mehr: `last_accrual_ts = i64::MAX`-Sentinel oder Status-Check im Accrual) (5) `status = Settlement`, Preis/TS setzen, Markt zum Settlement-Preis marken (§4.7) (6) Event `MarketSettlementInitiated`. — Das ist der M2-Degradierungspfad (§6.4) UND der M1/M3-Delisting-Pfad.

#### `update_config(...)` / `accept_admin()`
`update_config`: Options für `oracle_authority`, `keeper_authority`, `treasury_usdc`, `protocol_fee_share_bps`, `paused`, `pending_admin`. `accept_admin`: Signer = `pending_admin`, tauscht `admin`, cleart `pending_admin`. Events `ConfigUpdated`, `AdminTransferred`.

### 2.2 Oracle

#### `publish_index(updates: Vec<IndexUpdate>)` — der Herzschlag

```rust
pub struct IndexUpdate { pub market_id: u16, pub price: u64, pub session: u8, pub quality: u8 }
```

| Account | S | M | Constraint |
|---|---|---|---|
| `oracle_authority` | ✓ | | `config.oracle_authority == signer` |
| `config` | | | `!paused` |
| `lp_vault` | | ✓ | PnL-Cache |
| `remaining_accounts[i]` | | ✓ | Market-Account zu `updates[i].market_id` |

Ablauf je Update i: (1) Account deserialisieren, `owner == crate::ID`, `market.market_id == updates[i].market_id` (die PDA-Seeds sind damit transitiv bewiesen — market_id ist Seed) (2) `require!(price > 0, InvalidPrice)` (3) **Band:** wenn `market.index_price > 0`: `|Δ| × 10^4 ≤ index_price × max_index_change_bps` sonst Fehler `IndexBandExceeded` (Worker steppt echte Gaps in mehreren Publishes; Monitoring alarmiert bei Band-Riding) (4) **Borrow-Accrual** (§4.3) mit `u = total_locked/owned` aus `lp_vault` (5) `index_price`, `index_ts = clock`, `session`, `quality` setzen (6) **Re-Mark** (§4.7): Markt-PnL neu berechnen, Delta in `lp_vault.traders_pnl_cache` (7) zurückserialisieren. Kein Event je Update (Log-Spam/CU); ein Sammel-Event `IndicesPublished { count, ts }`.

Kapazität: ~12–15 Märkte je Tx ohne ALT (32-Byte-Key + 13-Byte-Update je Markt), alle ~60 mit Address-Lookup-Table in 1–2 Tx. Worker-Kadenz: heiße Märkte 5–10 s, Rest ≤ 30 s Round-Robin. **Wochenend-Semantik:** Der Worker publiziert den eingefrorenen Fair-Value WEITER (mit `session=1`, ggf. `quality.fair_stale`) — `index_ts` bleibt frisch. `max_index_age` prüft also Worker-Liveness, `session`/`quality` die ökonomische Frische. Damit ist das Staleness-Gate niemals das Wochenend-Gate (das wäre das gTrade-Einfrier-Problem).

### 2.3 User — LP-Seite

#### `deposit_lp(amount_usdc: u64, min_shares_out: u64)`
| Account | S | M | Constraint |
|---|---|---|---|
| `depositor` | ✓ | ✓ | |
| `config` | | | `!paused` |
| `lp_vault` | | ✓ | |
| `lp_mint` | | ✓ | `== lp_vault.lp_mint` |
| `liquidity_vault` | | ✓ | `== lp_vault.liquidity_vault` |
| `depositor_usdc` | | ✓ | TokenAccount, mint = usdc |
| `depositor_lp` | | ✓ | ATA(depositor, lp_mint), `init_if_needed` |
| `token_program`, `system_program` | | | |

Ablauf: (1) `amount ≥ min_deposit` (Erst-Deposit: ≥ 100 USDC) (2) NAV berechnen (§4.6); `require!(nav > 0 || supply == 0, VaultInsolvent)` (3) `fee = ⌈amount × deposit_fee_bps/10^4⌉`, `net = amount − fee` (4) `shares = supply == 0 ? net : ⌊net × supply / nav⌋`; `require!(shares ≥ min_shares_out && shares > 0)` (5) USDC `amount` → `liquidity_vault` (User-Transfer), `owned += amount` (Fee bleibt drin → Alt-LPs) (6) `mint_to(depositor_lp, shares)` signiert vom Vault-PDA (7) Event `LpDeposited { amount, fee, shares, nav_per_share }`.

#### `request_withdraw_lp(shares: u64)`
Accounts: `owner` (S,M), `config`, `lp_vault` (M), `lp_escrow` (M), `owner_lp` (M), `withdraw_request` (`init`, payer owner), `token_program`, `system_program`.
Ablauf: (1) `shares > 0`, Balance reicht (2) Transfer `shares` owner_lp → lp_escrow (3) Request anlegen (`request_ts = now`), `pending_withdraw_shares += shares` (4) Event. — Der Delay existiert, damit niemand einen NAV-Sprung (News, Cache-Lag) risikofrei per Sofort-Withdraw abgreift; Deposits deckt die Deposit-Fee.

#### `execute_withdraw_lp(min_amount_out: u64)`
Accounts: wie request + `liquidity_vault` (M), `owner_usdc` (M); `withdraw_request` mit `close = owner`.
Ablauf: (1) `now ≥ request_ts + withdraw_delay_sec` (2) NAV; `require!(nav > 0, VaultInsolvent)` (3) `gross = ⌊shares × nav / supply⌋` (4) `fee = ⌈gross × withdraw_fee_bps/10^4⌉`, `payout = gross − fee` (5) **Free-Liquidity-Guard:** `payout ≤ owned − total_locked` sonst `InsufficientFreeLiquidity` (Retry später; kein Teil-Execute in v1) (6) `require!(payout ≥ min_amount_out)` (7) `burn(lp_escrow, shares)`, USDC `payout` → owner, `owned −= payout` (Fee bleibt), `pending_withdraw_shares −= shares` (8) Event `LpWithdrawn`.

#### `cancel_withdraw_lp()`
Escrow-Shares zurück an Owner, Request schließen. Ablauf trivial, Event.

### 2.4 User — Trader-Seite

#### `open_position(side: u8, size_units: u64, collateral_usdc: u64, price_limit: u64)` — Open ODER Increase
| Account | S | M | Constraint |
|---|---|---|---|
| `trader` | ✓ | ✓ | Payer |
| `config` | | | `!paused` |
| `lp_vault` | | ✓ | |
| `market` | | ✓ | `status == Active` |
| `position` | | ✓ | `init_if_needed`, Seeds `[POSITION_SEED, market, trader, [side]]` |
| `trader_usdc` | | ✓ | mint = usdc |
| `collateral_vault` | | ✓ | `== lp_vault.collateral_vault` |
| `liquidity_vault` | | ✓ | Fee-LP-Anteil |
| `treasury_usdc` | | ✓ | `== config.treasury_usdc` |
| `token_program`, `system_program` | | | |

Ablauf:
1. Guards: `side ∈ {1,2}`, `size_units > 0`; frisch: `now − market.index_ts ≤ max_index_age_sec` (`IndexStale`).
2. Borrow-Accrual des Markts (§4.3), bei bestehender Position **Settle-on-Touch**: `fee_b = accrued_borrow(position)` von `collateral_usd` abziehen (Transfer collateral→liquidity, `owned += fee_b`), Snapshot rollen. `require!(collateral_usd > fee_b, CollateralExhausted)` (sonst ist die Position ohnehin liquidierbar).
3. `P_index' = index_price` (Split-Faktor ist bereits im publizierten Preis — Worker-seitig; on-chain nur Kontinuitäts-Update, §5.6).
4. Impact (§4.2): `notional_idx = ⌈S×P/1e6⌉`, `impact_bps = ⌈notional_idx / impact_scalar⌉`, `require!(impact_bps ≤ max_impact_bps, ImpactTooLarge)`.
5. Exec-Preis: Long `P_exec = ⌈P × (10^4 + impact)/10^4⌉`, Short `P_exec = ⌊P × (10^4 − impact)/10^4⌋`. Slippage: Long `P_exec ≤ price_limit`, Short `P_exec ≥ price_limit` (`PriceLimitExceeded`).
6. `Δcost`: Long `⌈S×P_exec/1e6⌉`, Short `⌊S×P_exec/1e6⌋` (§7). `open_fee = ⌈Δcost × open_fee_bps/10^4⌉`.
7. Collateral einzahlen: Transfer `collateral_usdc` trader → collateral_vault; dann Fee-Split raus: `fee_prot = ⌊open_fee × protocol_share/10^4⌋` → treasury, `open_fee − fee_prot` → liquidity_vault (`owned += fee_lp`), beides signiert vom Vault-PDA. `collateral_neu = collateral_alt + collateral_usdc − open_fee` (checked_sub → `FeeExceedsCollateral`).
8. Position updaten: `size += S`, `cost += Δcost`, `Δlocked = ⌈Δcost × payout_cap/10^4⌉`, `locked += Δlocked`.
9. **Margin (Initial):** `im_bps = session == 0 ? initial_margin_open_bps : initial_margin_closed_bps`; `equity = collateral + pnl(P_index)` (pnl konservativ gerundet §7); `require!(equity ≥ ⌈cost × im_bps/10^4⌉, InsufficientMargin)`. Größen-Guards: `min_position ≤ cost ≤ max_position`, `collateral ≥ min_collateral`.
10. **OI-Caps:** Seiten-Cap `cost_seite + Δcost ≤ ⌊owned × max_oi_share_bps/10^4⌋` (`OiCapExceeded`); Vault-Cap `total_locked + Δlocked ≤ ⌊owned × max_utilization_bps/10^4⌋` (`VaultUtilizationFull`).
11. Aggregate: `{long|short}_units += S`, `{long|short}_cost += Δcost`, `market.locked += Δlocked`, `vault.total_locked += Δlocked`; Re-Mark (§4.7).
12. Event `PositionOpened { trader, market_id, side, size, exec_price, cost_delta, collateral, fee, impact_bps, is_increase }`.

Bei `status == ReduceOnly` oder `Settlement`: Reject (`MarketNotActive` bzw. `MarketInSettlement`).

#### `close_position(size_to_close: u64 /* 0 = alles */, price_limit: u64)` — Close/Decrease, auch Settlement-Close
Accounts wie open, zusätzlich ohne `system_program`-Pflicht; `position` mit `close = trader` wenn voll geschlossen. `market.status ∈ {Active, ReduceOnly, Settlement}`.

Ablauf:
1. `S_c = size_to_close == 0 ? size : size_to_close`; `require!(S_c ≤ size)`; Rest-Guard: `size − S_c == 0 || cost_rest ≥ min_position` (`RemainderTooSmall`).
2. Borrow settlen (voll, wie oben; im Settlement-Modus ist der Index eingefroren → accrued = 0).
3. Preis: Normalfall `P = index_price` (Frische-Gate!) mit Impact GEGEN den Trader (Long-Close = Short-Impact: `P_exec = ⌊P×(10^4 − impact)/10^4⌋`; Short-Close spiegelbildlich) + `price_limit`-Check. **Settlement-Modus:** `P_exec = settlement_price`, KEIN Impact, KEINE Close-Fee, kein Frische-Gate.
4. Anteilige Basis: `cost_c = ⌊cost × S_c / size⌋`, `locked_c = ⌊locked × S_c / size⌋`, `coll_c = ⌊collateral × S_c / size⌋` (bei Voll-Close exakt Restwerte — keine Rundungsleichen).
5. PnL: Long `pnl = ⌊S_c×P_exec/1e6⌋ − cost_c`, Short `pnl = cost_c − ⌈S_c×P_exec/1e6⌉` (i128). **Clamp:** `pnl ≤ locked_c` (Payout-Cap) und `pnl ≥ −(coll_c)` wirtschaftlich (Verlust > Collateral-Anteil frisst Rest-Collateral — bei Teil-Close wird der Überhang vom verbleibenden Collateral abgezogen; wenn auch das nicht reicht → Position ist liquidierbar, `close` rejected mit `UseLiquidation`... vereinfachend: bei `equity_gesamt < 0` Reject, Liquidation ist der Pfad).
6. `close_fee = ⌈(S_c×P_exec/1e6) × close_fee_bps/10^4⌉` (0 im Settlement), Split wie bei open.
7. Zahlungsflüsse: Verlust `L = max(−pnl, 0)`: Transfer `min(L, coll_c)` collateral→liquidity, `owned += …`. Gewinn `G = max(pnl, 0)`: Transfer `G` liquidity→trader, `owned −= G`. Rest-Collateral-Anteil `coll_c − L_gedeckt − close_fee` → trader.
8. State: `size −= S_c`, `cost −= cost_c`, `locked −= locked_c`, `collateral −= coll_c`; Aggregate & `total_locked` entsprechend; Re-Mark. Voll-Close: Account schließen (Rent → trader).
9. Event `PositionClosed { …, reason: User|Settlement, pnl, borrow_paid, fee }`.

#### `add_collateral(amount: u64)`
Accounts: trader (S), config, lp_vault, market (M — Borrow-Accrual), position (M, `owner == trader`), trader_usdc (M), collateral_vault (M), liquidity_vault (M), token_program.
Ablauf: Borrow settlen → Transfer amount → `collateral += amount` → Event. Keine Margin-Prüfung nötig (nur verbessernd). Erlaubt in JEDEM Status außer Paused (Rettung vor Liquidation muss immer möglich sein).

#### `remove_collateral(amount: u64)`
Wie add, Richtung zurück (Vault-PDA signiert). Guards: Borrow settlen; danach `equity − amount ≥ ⌈notional_current × initial_margin(session)/10^4⌉` mit `notional_current = S×P_index/1e6` (konservativ: Initial-, nicht Maintenance-Margin) UND `collateral − amount ≥ min_collateral`; Index frisch; `status == Active`. Event.

### 2.5 Keeper (permissionless)

#### `liquidate()`
| Account | S | M | Constraint |
|---|---|---|---|
| `liquidator` | ✓ | ✓ | beliebig (permissionless) |
| `config` | | | `!paused` |
| `lp_vault` | | ✓ | |
| `market` | | ✓ | `status != Settlement` (dort: force_settle) |
| `position` | | ✓ | `close = position.owner` — Rent zurück an Trader |
| `position_owner` | | ✓ | `== position.owner` (Rent-Empfänger, /// CHECK) |
| `owner_usdc` | | ✓ | ATA(position.owner, usdc), `init_if_needed` payer liquidator |
| `liquidator_usdc` | | ✓ | mint = usdc |
| `collateral_vault`, `liquidity_vault`, `treasury_usdc` | | ✓ | wie oben |
| `token_program`, `system_program` | | | |

Ablauf:
1. Frische: `now − index_ts ≤ max_index_age_sec` (`IndexStale`) — eine Liquidation zu totem Preis ist die SK-Hynix-Falle.
2. Borrow-Accrual + Settle (accrued → Vault).
3. `equity = collateral + pnl(P_index)` (pnl vault-günstig gerundet), `maint = ⌈(S×P_index/1e6) × maintenance_margin_bps/10^4⌉`; `require!(equity < maint, NotLiquidatable)`.
4. Voll-Close zum **Index-Preis ohne Impact** (Begründung: Liquidationen dürfen nie an virtueller Tiefe scheitern; die Liq-Fee ersetzt den Impact ökonomisch).
5. `penalty = min(⌈notional × liq_fee_bps/10^4⌉, max(equity, 0))` — Penalty nie aus Substanz, die nicht da ist.
6. Flüsse: Verlust wie bei close (collateral→liquidity, `owned += …`). `keeper_reward = ⌊penalty × liq_keeper_share/10^4⌋` → liquidator_usdc; `penalty_rest`: Protokoll-Anteil → treasury, Rest → liquidity (`owned += …`). `payout_trader = max(equity − penalty, 0)` → owner_usdc.
7. **Bad Debt:** wenn `equity < 0`: Verlust > Collateral — der Fehlbetrag ist einfach nicht einbringbar; `owned` erhält nur das Collateral. Event `BadDebtIncurred { market_id, shortfall }` (Monitoring-Alarm; der Vault trägt es — deshalb Payout-Caps, OI-Caps, konservative Hebel).
8. Aggregate/locked/Re-Mark wie close. Event `PositionLiquidated { …, penalty, keeper_reward, payout_trader }`.

Keine Teil-Liquidation in v1 (Positionen sind durch `max_position_usd` klein; Komplexität gespart — dokumentierte Decke).

#### `force_settle_position()`
Accounts wie liquidate (ohne liquidator-Reward-Zwang; kleiner fixer Keeper-Tip `FORCE_SETTLE_TIP_USD = 1e6` aus dem Trader-Rest, damit Cranking bezahlt ist).
Guards: `market.status == Settlement`, `now ≥ settle_after_ts`. Ablauf = close_position-Pfad zum `settlement_price` (kein Impact, keine Fee, Borrow eingefroren), Payout an Owner, Tip an Caller. Event `PositionForceSettled`.

---

## 3. Events (`events.rs`)

`ConfigInitialized`, `ConfigUpdated`, `AdminTransferred`, `LpVaultInitialized`, `MarketCreated`, `MarketParamsUpdated`, `MarketStatusChanged { old, new }`, `SplitFactorUpdated { old, new }`, `MarketSettlementInitiated { settlement_price, settle_after_ts }`, `IndicesPublished { count, ts }`, `LpDeposited { depositor, amount, fee, shares, nav_per_share_e6 }`, `LpWithdrawRequested`, `LpWithdrawn { owner, shares, gross, fee, payout }`, `LpWithdrawCancelled`, `PositionOpened { trader, market_id, side, size_delta, exec_price, cost_delta, collateral, fee, impact_bps, is_increase }`, `PositionClosed { trader, market_id, side, size_closed, exec_price, pnl, borrow_paid, fee, reason }`, `CollateralAdded`, `CollateralRemoved`, `PositionLiquidated { trader, market_id, side, index_price, equity, penalty, keeper_reward, payout_trader }`, `BadDebtIncurred { market_id, shortfall }`, `PositionForceSettled`. Alle mit `timestamp: i64` (Konvention creator-market-v2).

---

## 4. Mathematik exakt (c)

### 4.1 Notional & PnL

```
notional_idx  = S × P_index / 1e6                            (u128→u64, Rundung kontextabhängig §7)
Long : pnl = ⌊S × P / 1e6⌋ − cost_usd                        (i128; cost bei Entry aufgerundet)
Short: pnl = cost_usd − ⌈S × P / 1e6⌉                        (cost bei Entry abgerundet)
```

**M2 identisch** — weil der M2-„Preis" ein positiver Offset-Index ist (§6): keine Sonder-PnL-Formel, kein signed price im Programm.

### 4.2 Entry mit Price-Impact gegen den Vault

Lineares Jupiter-Modell (impact_bps ∝ Trade-Notional), Parameter als „USDC je bp":

```
impact_bps  = ⌈ notional_idx / impact_scalar_usd ⌉            (Reject wenn > max_impact_bps)
Open  Long : P_exec = ⌈ P_index × (10^4 + impact_bps) / 10^4 ⌉
Open  Short: P_exec = ⌊ P_index × (10^4 − impact_bps) / 10^4 ⌋
Close Long : P_exec = ⌊ P_index × (10^4 − impact_bps) / 10^4 ⌋
Close Short: P_exec = ⌈ P_index × (10^4 + impact_bps) / 10^4 ⌉
```

Immer gegen den Trader, Erlös verbleibt implizit beim Vault (schlechterer Entry/Exit = besserer Vault-PnL). Beispiel M1 (scalar $20k/bp): $10k-Trade → 1 bp, $100k → 5 bp… nein: ⌈100_000e6/20_000e6⌉ = 5 bp. Auf dem M2-Offset-Index (~10000) gilt: 1 relativer bp ≈ 1 Indexpunkt ≈ 1 Spread-bp — die Impact-Semantik bleibt intuitiv.

### 4.3 Borrow-Fee (utilization-basiert, kumulativer Index — Lending-Muster)

Kein Funding zwischen Seiten; beide Seiten zahlen Haltekosten an den Vault (Jupiter-JLP-Mechanik: Rate ∝ Utilization; Accrual über monotonen `cumulativeInterestRate`-Zähler + Positions-Snapshot). Pro Sekunde, lazy bei jeder Markt-Berührung (publish/open/close/add/remove/liquidate):

```
u_bps        = ⌊ lp_vault.total_locked_usd × 10^4 / lp_vault.owned_liquidity_usd ⌋   (0 wenn owned = 0)
Δindex       = Δt_sec × borrow_rate_hr_cbps × u_bps × RATE_SCALE / BORROW_DENOM
               mit BORROW_DENOM = 3600 × 100 × 10^4 × 10^4 = 3.6e13
cum_borrow_index += Δindex        (u128, monoton)
accrued_fee  = ⌈ position.cost_usd × (cum_borrow_index − borrow_snapshot) / RATE_SCALE ⌉
```

Kontrolle: 100 % Utilization, Rate 500 cbps (5 bp/h), 1 h ⇒ Δindex = 3600×500×10^4×1e12/3.6e13 = 5e8 ⇒ fee = cost × 5e8/1e12 = cost × 5·10⁻⁴ = 5 bp. ✓ Bemessungsgrundlage ist `cost_usd` (Entry-Notional, wie Jupiters `sizeUsd`) — stabil, kein Re-Pricing nötig. Settle-on-Touch: Fee wird bei jeder Positions-Berührung vom Collateral abgezogen (Transfer collateral→liquidity, `owned += fee`), Snapshot = aktueller Index. Borrow geht zu 100 % an LPs (kein Protokoll-Anteil — bewusste Vereinfachung, LP-Anreiz).

### 4.4 Maintenance Margin & Liquidationspreis

```
equity(P)   = collateral − accrued_borrow + pnl(P)
maint(P)    = ⌈ S × P / 1e6 × maintenance_margin_bps / 10^4 ⌉
liquidierbar ⇔ equity(P_index) < maint(P_index)
```

Geschlossene Form (UI/Keeper; on-chain zählt NUR der Equity-Check — der Liq-Preis wandert mit der Borrow-Fee):

```
Long : P_liq = (S×E/1e6 − C + F) × 1e6 × 10^4 / (S × (10^4 − m))
Short: P_liq = (S×E/1e6 + C − F) × 1e6 × 10^4 / (S × (10^4 + m))
       E = cost×1e6/S (Avg-Entry), C = collateral, F = accrued_borrow, m = maintenance_margin_bps
```

Plausibilität M1 (5x, m = 750): Long 5x → Liquidation bei ca. −13,4 % Preisbewegung; Gap-Risiko übers Wochenende bleibt (ehrlich dokumentieren, Ostium/gTrade-Lektion) — dafür Session-Hebel 2x und der Freeze-Index (§2.2).

### 4.5 Liquidations-Bonus & Fee-Split

```
penalty       = min( ⌈notional_index × liq_fee_bps / 10^4⌉ , max(equity, 0) )
keeper_reward = ⌊ penalty × liq_keeper_share_bps / 10^4 ⌋            → Caller
protocol_cut  = ⌊ (penalty − keeper_reward) × protocol_fee_share_bps / 10^4 ⌋ → Treasury
rest          = penalty − keeper_reward − protocol_cut               → Vault (owned +=)
payout_trader = max(equity − penalty, 0)
```

### 4.6 LP-Share-Preis (Vault-NAV inkl. unrealisiertem Trader-PnL)

```
nav (i128)   = owned_liquidity_usd − traders_pnl_cache
supply       = lp_mint.supply
Deposit : shares = supply == 0 ? net : ⌊ net × supply / nav ⌋        (net = amount − deposit_fee)
Withdraw: gross  = ⌊ shares × nav / supply ⌋ ;  payout = gross − ⌈gross × withdraw_fee/10^4⌉
nav ≤ 0 ⇒ VaultInsolvent: alle LP-Operationen blockiert (Admin-Entscheid nötig)
```

`traders_pnl_cache` > 0 heißt „Trader liegen vorn" → NAV sinkt. `total_locked` wird NICHT abgezogen (reserviert, aber Eigentum); Free-Liquidity-Guard beim Withdraw: `payout ≤ owned − total_locked`. Buchwert-NAV statt Token-Balance ⇒ Donation-/First-Depositor-Inflation-Angriffe greifen nicht (zusätzlich: Erst-Deposit ≥ 100 USDC).

### 4.7 PnL-Cache-Pflege (Re-Mark) — die NAV-Frische-Konstruktion

Jede Instruktion, die einen Markt mit frischem Preis berührt (publish_index, open, close, liquidate, force_settle):

```
pnl_m(neu) = (long_units×P/1e6 − long_cost) + (short_cost − short_units×P/1e6)     (i128)
pnl_m_clamped = min(pnl_m, +locked_usd)        // Payout-Cap: mehr als locked ist nie zahlbar
vault.traders_pnl_cache += pnl_m_clamped − market.marked_pnl
market.marked_pnl = pnl_m_clamped
```

Bei OI-Änderungen (open/close/liquidate) werden ERST die Aggregate aktualisiert, DANN mit demselben Preis re-markt. Invariante I5: `traders_pnl_cache == Σ marked_pnl`. Frische-Schranke des NAV = Worker-Publish-Kadenz (≤ 30 s über alle Märkte); Restrisiko „LP handelt auf Sekunden-altem NAV" wird von Deposit-Fee + Withdraw-Delay ökonomisch neutralisiert — bewusste, dokumentierte Vereinfachung statt „alle 60 Markt-Accounts in jeder LP-Tx" (Tx-Limit macht das unmöglich).

### 4.8 OI-Caps relativ zum Vault

```
Seiten-Cap : {long|short}_cost + Δcost ≤ ⌊ owned × max_oi_share_bps / 10^4 ⌋       je Markt & Seite
Vault-Cap  : total_locked + Δlocked   ≤ ⌊ owned × max_utilization_bps / 10^4 ⌋      global
Positions-Caps: min_position ≤ cost ≤ max_position ; collateral ≥ min_collateral
```

Caps atmen mit dem Vault (Produktanforderung „relativ zum Vault"); `max_position_usd` als absoluter Not-Deckel bleibt.

---

## 5. Rundung, Overflow, Politik (d)

### 5.1 Rundungsregel: IMMER zugunsten des Vaults

Begründung: Der Vault ist passive Gegenseite JEDER Position — systematischer Rundungs-Bias gegen den Vault wäre eine mikroskopische, aber garantierte Dauerblutung, die ein Bot mit Miniatur-Trades industrialisieren könnte (viele Trades × ½ μUSDC). Vault-günstige Rundung macht Dust zu LP-Ertrag und hält die Solvenz-Invarianten strikt. Pro Operation ≤ 1 μUSDC — für Trader unmessbar.

| Größe | Richtung | Implementierung |
|---|---|---|
| Trader zahlt (Fees, Borrow, Cost-Basis Long, Impact-Preis Long-Open) | AUF | `ceil_div` |
| Trader erhält (Payout, PnL-Wert Long, Shares bei Deposit, Withdraw-Gross, Keeper-Reward) | AB | `floor` (Standard-Div) |
| Cost-Basis Short (Guthaben des Traders) | AB | floor |
| Positions-Wert Short bei Bewertung (Schuld) | AUF | ceil |
| `locked` (Reserve) | AUF | mehr Reserve = konservativer |
| Teil-Close-Anteile (cost/locked/collateral) | AB | Rest verbleibt in Position; Voll-Close nimmt exakte Restwerte — keine Dust-Leichen |

Helpers in `utils/math.rs`: `mul_div_floor(a,b,c) -> Result<u64>`, `mul_div_ceil`, `i128_mul_div_floor`, alle über u128/i128 mit `ok_or(MathOverflow)`.

### 5.2 Overflow-Politik

- **Jede** Multiplikation zweier u64 zuerst nach u128 heben; Division in u128; Rückkonversion `try_into().map_err(|_| MathOverflow)`. Kein nacktes `as`-Narrowing im Rechenpfad.
- PnL/Equity/NAV durchgehend i128; Vorzeichenwechsel nur an definierten Clamp-Stellen.
- `checked_add/sub/mul/div` überall (creator-market-Regel 10); `saturating_*` NUR für Info-Zähler (`cum_fees_usd` etc.) und Event-Felder — nie für Buchführung.
- `cum_borrow_index` u128: selbst 10 Jahre Vollauslastung bei 20 bp/h ≈ 1,75e13 ≪ u128.
- Worst-Case-Kontrolle: `S×P ≤ 1.8e19 × … ` — durch `max_position_usd` ist `notional ≤ 2.5e10` μUSDC; alle Produkte bleiben < 1e30 ≪ u128::MAX.

### 5.3 Solvenz-Invarianten (Test-Suite prüft nach jeder Ix)

- **I1** `liquidity_vault.amount ≥ owned_liquidity_usd` (Überschuss nur durch Donations)
- **I2** `collateral_vault.amount == Σ position.collateral_usd`
- **I3** `lp_vault.total_locked == Σ market.locked_usd == Σ position.locked_usd`
- **I4** `total_locked ≤ ⌊owned × max_utilization/10^4⌋` (nach jeder Open/Withdraw)
- **I5** `traders_pnl_cache == Σ market.marked_pnl`
- **I6** Markt-Aggregate == Σ seiner Positionen (units & cost, je Seite)
- **I7** `payout_trader + vault_delta + treasury_delta + keeper_delta == collateral_delta ± pnl` je Close/Liq (Erhaltungssatz)

---

## 6. M2-Spezifik: der Konvergenz-Index (Welt-Unikat, sauber modelliert)

### 6.1 Modell: Offset-Index statt vorzeichenbehaftetem Spread

Der publizierte M2-Index ist NICHT der Spread selbst, sondern:

```
index_M2 = 10000 + spread_bp        wobei  spread_bp = (P_wrapper_impact − fair) / fair × 10^4
on-chain: index_price = index_M2 × 1e6      (z. B. Spread +135 bp → 10_135_000_000)
Anzeige : spread_bp = index_price/1e6 − 10000
```

`P_wrapper_impact` = impact-gewichteter Preis aus unseren 10k-Quotes (Produktentscheidung, nicht Mid), `fair` = Referenzkurs × Multiplikator (bestehende Maschine). Der Index ist ökonomisch „Wrapper-Preis in bp des fairen Werts".

**Warum Offset statt signed:** (1) Der Index ist konstruktiv positiv (Wrapper-Preis > 0) → ALLE M1-Formeln (PnL, Impact, Margin, Liq-Preis, Bands, Events) gelten unverändert — null Sonderpfade, null `i64`-Preise, keine Division durch einen Entry nahe 0, kein Liq-Preis, der das Vorzeichen wechselt. (2) Long Index = Long Wrapper vs. fair (Wette auf Prämie/Konvergenz von unten), Short = Wette auf Discount/Konvergenz von oben — exakt die Basis-Trade-Ökonomie: Wer 100 bp Konvergenz auf $10.000 Notional verdienen will, braucht $10.000 Exposure, wie beim echten Cash-and-Carry. (3) Hebel „2x" heißt hier ehrlich: 2× Basis-Exposure; eine 500-bp-Spread-Bewegung = 5 % Index-Move = 10 % Equity-Move — konservativ per Konstruktion, passend zu „enge Caps". Verworfene Alternative (signed Index + Margin-per-bp wie Futures-Tick-Value): mächtiger fürs Spread-Gefühl, aber eigener Margin-Formalismus, Sonder-Liquidationsmathematik und negativer-Preis-Handling in jedem Guard — für v1 klar unterlegen.

Konsequenzen im Market-Account: `payout_cap_bps = 2000` (Max-Profit 20 % des Notionals ≈ 2000 bp Spread-Bewegung — praktisch nie bindend, deckelt den Vault hart), `max_oi_share_bps = 200`, beide Margins 5000 (2x), `max_index_change_bps = 200` je Publish.

### 6.2 Wochenende / stale fair

M2 bleibt am Wochenende OFFEN (das Wochenend-Depeg ist der Use-Case). `fair` friert am Freitag-Close ein (Multiplikator läuft weiter); der Worker publiziert weiter mit `quality.fair_stale = 1`. UI zeigt das prominent; on-chain keine Sonderbehandlung außer dem ohnehin geltenden 2x. Das importiert bewusst das Kraken/CF-Problem (dünne Wochenend-Wrapper-Liquidität) — gemildert durch Impact-Gewichtung (10k-Quotes statt Mid, manipulationsresistenter als jeder Pool-Mid) und die engen Caps.

### 6.3 Nur Ampel-liquide Wrapper (43)

Markterstellung folgt der bestehenden Ampel: nur `liquid`-Wrapper bekommen M2-Märkte. Die Ampel-Hysterese (3 Läufe rauf / 8 runter) liefert das Degradierungssignal.

### 6.4 Settlement bei Markt-Degradierung

Wrapper fällt unter `liquid` (Hysterese bestätigt): (1) Admin: `set_market_status(ReduceOnly)` — keine neuen Opens, Closes laufen normal weiter (Index wird weiter publiziert, solange Quotes existieren). (2) Bleibt er degradiert (z. B. 72 h) oder stirbt der Preisstrom: `initiate_settlement(settlement_price = 30-min-TWAP des Index, settle_after_ts = now + 24h)` — der Band-Guard (±5 % vs. letzter Index) verhindert willkürliche Settlement-Preise. (3) 24 h Selbst-Close zum Settlement-Preis (fee- und impactfrei, Borrow eingefroren). (4) Danach `force_settle_position` permissionless (1-USDC-Tip). Kein Trader bleibt in einem toten Markt gefangen, der Vault trägt kein offenes Risiko auf einem Preis, der nicht mehr existiert. Identischer Pfad für M1-Delisting und M3 (z. B. tatsächlicher IPO: Settlement auf letzten Composite).

### 6.5 M3-Notiz

M3 nutzt dieselbe Mechanik wie M1 mit `P = liquiditätsgewichteter Wrapper-Composite` (kein Börsenkurs existiert; Composite ist off-chain aus den Wrapper-Quotes gebaut, dokumentiert öffentlich herleitbar — Anti-Positionierung). Session-Flag ungenutzt (`session = 0` konstant, beide Margin-Regime gleich), breite Bands via `max_index_change_bps` + hohe Fees/Impact, `max_index_age 120 s`.

---

## 7. Oracle-Sicherheit (Design-Begründung)

Einziger Publisher = unser Worker (`oracle_authority`). Die drei 2026er-Lektionen sind eingebaut: **SK Hynix** (ein anomaler Print) → Publish-Band `max_index_change_bps` je Update + globaler `paused`-Hebel + Ampel-/Quality-Flags; **Ostium** (Key-Kompromiss) → Authority-Trennung (Oracle-Hot-Key kann NUR publizieren, im Band; kann weder Params ändern noch abheben; Schaden pro Zeiteinheit durch Band × Kadenz gedeckelt, Monitoring alarmiert bei Band-Riding), 2-Step-Admin; **JELLY/POPCAT** (Vault zahlt toxischen Flow) → Payout-Caps, OI-Caps je Seite, enge M2-Caps, Impact-gewichteter Index statt Mid. Staleness-Gate (`max_index_age_sec`) auf jeder Ausführung inkl. Liquidation. On-Chain-Pyth-Cross-Check für die 16 Live-Feeds (M1) ist als Stretch notiert, nicht v1 (Multiplikator ist f64 im Mint — On-Chain-Floats vermeiden wir; der Check liefe über einen vom Worker publizierten skalierteren Vergleichswert und brächte gegen einen kompromittierten Worker-Key wenig).

---

## 8. Datei-Layout & Umfangsschätzung (e)

```
programs/perp/
├── Cargo.toml
└── src/
    ├── lib.rs                                  ~190  (declare_id, 19 Ix-Einträge, Doc-Kommentare)
    ├── constants.rs                            ~90   (Seeds, Skalen, BORROW_DENOM, Grenzwerte)
    ├── errors.rs                               ~130  (~34 Varianten, sprechende #[msg])
    ├── events.rs                               ~170  (21 Events)
    ├── state.rs                                ~380  (5 Accounts, manuelle LEN-Blöcke, Enums)
    ├── utils/
    │   ├── mod.rs                              ~10
    │   ├── math.rs                             ~160  (mul_div floor/ceil, i128-Helpers, Tests inline)
    │   ├── margin.rs                           ~140  (pnl, equity, initial/maintenance-Checks, liq-Formel)
    │   ├── borrow.rs                           ~90   (accrue_market, accrued_position, settle_on_touch)
    │   ├── vault.rs                            ~150  (nav, re_mark, lock/unlock, oi-caps, fee-split)
    │   └── transfer.rs                         ~80   (usdc user→vault, vault→x mit PDA-Signer)
    └── instructions/
        ├── mod.rs                              ~10
        ├── admin/  (mod + 8 Dateien)           ~820  (init_config 90, init_lp_vault 140, create_market 160,
        │                                              update_market_params 140, set_market_status 60,
        │                                              initiate_settlement 90, update_config 90, accept_admin 40)
        ├── oracle/ (mod + publish_index)       ~180
        ├── user/   (mod + 8 Dateien)           ~1160 (deposit_lp 130, request_withdraw 90, execute_withdraw 140,
        │                                              cancel_withdraw 60, open_position 260, close_position 280,
        │                                              add_collateral 80, remove_collateral 110)
        └── keeper/ (mod + 2 Dateien)           ~360  (liquidate 220, force_settle_position 130)
                                        Summe  ~4120 LOC Rust
tests/ (LiteSVM, in Anchor v1 integriert)       ~1400 LOC
        (Schwerpunkte: Invarianten I1–I7 nach jeder Ix; Rundungs-Property-Tests;
         Borrow-Index-Zeitreihen; M2-Offset-Roundtrips; Settlement-Pfad; Liq-Grenzfälle;
         NAV-Cache-Konsistenz publish↔trade; Bad-Debt-Pfad)
```

Fahrplan-Realismus: ~4,1k LOC Programm + 1,4k Tests in 5 Wochen ist machbar, WEIL Account-Modell, Formeln, Guards und Rundungsrichtungen hier vorab fixiert sind und die Konventionen (Instruction-Skelette, LEN-Blöcke, Fehlerklassen) aus creator-market-v2 kopierbar sind. Reihenfolge-Empfehlung: state/constants/errors/math → init/create/publish → open/close (Kern-Duo, größte Sorgfalt) → LP-Trio → liquidate → settlement → Params-Politur.

## Referenzen

- Jupiter Perps Fee-Mechanik (Borrow statt Funding, stündlich, utilization-basiert): [support.jup.ag](https://support.jup.ag/hc/en-us/articles/18735045234588-What-are-the-fees-associated-with-Jupiter-Perps)
- Position-Account / kumulativer Zins-Index (`cumulativeInterestRate` ↔ Snapshot): [developers.jup.ag](https://developers.jup.ag/docs/perps/position-account.md)
- Price-Impact linear (`trade_impact_fee_scalar`), Gauntlet-Kalibrierung: [gauntlet.xyz](https://www.gauntlet.xyz/resources/jupiter-perpetuals-fee-structure-implementation-and-proposed-adjustments), [IDL-Parsing-Beispiele](https://github.com/julianfssen/jupiter-perps-anchor-idl-parsing)
### Kapitel-1-Entscheidungen

1. **Eine Skala 1e6 für Preis, Größe UND USDC** (statt 1e8-Preis): eliminiert Umskalierungsfehler als Fehlerklasse; Pyth-Präzisionsverlust ≤ 0,005 bp ist irrelevant.
2. **M2 als Offset-Index `10000 + spread_bp`** (statt signed Spread): konstruktiv positiv → 100 % Wiederverwendung der M1-Mathematik (PnL/Margin/Liq/Impact), keine Vorzeichen-Sonderpfade; 1 relativer bp ≈ 1 Spread-bp bleibt intuitiv.
3. **Position speichert `size + cost_usd`** statt Avg-Entry-Preis: kein Rundungsdrift bei Increases; Entry-Preis nur für Events abgeleitet.
4. **Oracle-State im Market-Account** (kein separater PriceFeed-Account): spart pro Trade einen Account und macht Publish = Preis + Borrow-Accrual + PnL-Mark atomisch.
5. **Borrow-Fee statt Funding** (Jupiter-JLP-Muster): beide Seiten zahlen utilization-basierte Rate an den Vault via kumulativem u128-Index (RATE_SCALE 1e12) + Positions-Snapshot, lazy Settle-on-Touch; Bemessung auf Entry-Notional (`cost_usd`).
6. **Ein globaler LP-Vault, LP-Anteil als SPL-Mint** (6 Decimals): wallet-sichtbar/composable; NAV als Buchwert (`owned_liquidity`) statt Token-Balance → Donation-/Inflation-Angriffe wirkungslos.
7. **Zwei getrennte Token-Accounts** `vault_liquidity` / `vault_collateral` (+ `lp_escrow`): saubere Invarianten (I1/I2), auditierbare Zahlungsflüsse.
8. **NAV-Frische über PnL-Cache** (`traders_pnl_cache`, gepflegt von publish/open/close/liquidate, positiv geclampt auf `locked`) statt „alle ~60 Märkte in jeder LP-Tx" (physisch unmöglich); Restrisiko neutralisiert durch Deposit-Fee (10 bp) + Withdraw-Delay (300 s, Request→Execute mit Share-Escrow).
9. **Payout-Cap via `locked_usd`** (M1/M3 100 %, M2 20 % des Entry-Notionals): Vault-Payout hart gedeckelt (JELLY-Lektion); Utilization = locked/owned.
10. **Price-Impact linear** (Jupiter-Modell) als Exec-Preis-Shift gegen den Trader, Parameter „USDC je bp" (`impact_scalar_usd`), Deckel `max_impact_bps` mit Reject; Liquidationen OHNE Impact (dürfen nie an virtueller Tiefe scheitern — Liq-Fee ersetzt ihn).
11. **Session-Hebel (5x/2x)** als Open-Time-Regel über `market.session` vom Publisher; Wochenende: Worker publiziert eingefrorenen Fair weiter (`index_ts` frisch, `quality.fair_stale`) → Staleness-Gate prüft Liveness, Flags die Ökonomie; Bestandspositionen werden nicht zwangsreduziert.
12. **Liquidation permissionless, voll (keine Teil-Liq)**, Equity-Check on-chain maßgeblich (kein gespeicherter Liq-Preis); Penalty aus Rest-Equity, Split Keeper/Treasury/Vault; Bad Debt trägt der Vault mit Event + Alarm.
13. **Settlement-Pfad für Degradierung/Delisting**: ReduceOnly → `initiate_settlement` (TWAP-Preis, Band ±5 % gegen Admin-Willkür, Borrow-Freeze, 24 h Grace) → permissionless `force_settle_position` mit 1-USDC-Tip.
14. **Corporate Actions über `split_factor_e6`** im Market (Kontinuitätsfaktor, Admin-Update mit Band 1:25) — Positionen bleiben unangetastet; Synergie mit unserer Multiplikator-/Pending-Split-Maschine.
15. **Rundung IMMER pro Vault** (Trader zahlt ceil, erhält floor; locked ceil): passive Gegenseite darf keinen industrialisierbaren Dust-Bias gegen sich haben; Dust wird LP-Ertrag.
16. **Oracle-Härtung**: Authority-Trennung (Hot-Publish-Key ≠ Cold-Admin), Publish-Band je Update, globale Pause, Staleness-Gate auf jeder Ausführung inkl. Liquidation — direkte Antworten auf SK-Hynix/Ostium/JELLY.
17. **Batch-Publish** via `remaining_accounts` (~12–15 Märkte/Tx, mit ALT alle): hält On-Chain-Kosten des Push-Oracles beherrschbar.
18. **xStocks-Collateral (CollateralAccount) explizit v2**: verdoppelt Liquidationslogik; nur Padding-Reserven in v1.
19. Konventionen 1:1 aus creator-market-v2 (Datei-pro-Instruction, manuelle LEN-Blöcke, checked-Math, require!-Guards, Admin-Check je Admin-Ix, Events mit timestamp).
### Kapitel-1-Offene-Fragen

1. **Oracle-Key-Betrieb**: Ein Hot-Key mit Band ist die v1-Antwort — reicht das fürs Mainnet-Narrativ, oder wollen wir fürs Pitch bereits Multisig/Threshold-Publish (z. B. 2-of-3-Worker) einplanen? Band-Werte (100/200/100 bp je Publish) sind Vorschläge und müssen gegen echte Gap-Historie (Monday-Opens, Earnings) kalibriert werden — Daten haben wir in `price_points`.
2. **Alle Zahlen-Parameter sind Vorschläge** (Margins, Fees, Borrow-Raten, Impact-Scalars, Caps, Delays — Tabellen in §1.3/§4): vor Devnet-Launch eine Kalibrier-Session gegen unsere Messdaten (Spread-Verteilungen aus Messung 3/6, Wochenend-Vol aus PERPS-RESEARCH §2).
3. **NAV-Cache-Frische**: Schranke = Worker-Publish-Kadenz (≤ 30 s). Für Hackathon/Devnet klar okay; fürs Mainnet entscheiden, ob Withdraw-Delay 300 s reicht oder ein „Mark-Sweep-Beweis" (Keeper-Crank, der Vollständigkeit attestiert) nachgerüstet wird.
4. **M2 am Wochenende**: fair friert ein → Index misst Wrapper vs. Freitags-Fair. Bewusst offen gelassen, ob wir zusätzlich Wochenend-Fees (Vest-Modell, Parameter existiert via open_fee-Update) oder ReduceOnly-Wochenenden für einzelne M2-Märkte wollen.
5. **M1-Opens bei Börse-zu gegen eingefrorenen Index** (2x): Produktentscheidung sagt 2x erlaubt; Alternative (Ostium: komplett zu) wäre on-chain nur ein Param (`initial_margin_closed = 10000` → faktisch 1x) bzw. ReduceOnly-Automatik. Armin bestätigen lassen, dass „handeln gegen eingefrorenen Preis, Montags-Gap-Risiko beim Trader" das gewollte, ehrlich kommunizierte Modell ist.
6. **Liquidation permissionless ab Tag 1** (mein Design) vs. zunächst keeper-only: permissionless ist glaubwürdiger und der Staleness-Guard schützt — aber bei einem Oracle-Vorfall liquidiert die Menge schneller als ein Admin pausieren kann. Ggf. v1: permissionless + `paused`-Drill dokumentieren.
7. **Borrow-Rate-Kurve**: v1 linear in Utilization (Rate = max_rate × u). Jupiter nutzt faktisch dasselbe; Kink-Kurve (flach bis 80 %, steil danach) wäre ein kleiner Patch in `borrow.rs` — brauchen wir sie für den Pitch?
8. **Settlement-Band ±5 %** gegen den letzten Index: genügt das als Anti-Willkür-Guard, oder soll der Settlement-Preis zusätzlich vom Oracle-Key (statt Admin) signiert kommen müssen (4-Augen on-chain: Admin initiiert, Preis muss letztem Publish entsprechen)?
9. **USDC-Wahl Devnet** für den Hackathon (Circle-Devnet-USDC `4zMMC9…` wie im creator-market-Projekt vs. eigener Test-Mint mit Faucet) — betrifft nur Deployment-Skripte, nicht das Programm.
10. **Repo-Platzierung**: neuer Anchor-Workspace `programs/perp` im bestehenden Monorepo (mein Vorschlag — Colosseum-Judges sehen Maschine + Programm zusammen) vs. separates Repo. Armin entscheiden lassen; CI (`anchor build` + LiteSVM) muss in `npm run check`-Logik integriert werden.
11. **Stretch nicht spezifiziert**: On-Chain-Pyth-Cross-Check für die 16 M1-Live-Feeds (Skizze §7) und xStocks-Collateral (§1.6) — beide bewusst als v2 markiert; bei Zeitüberschuss zuerst den Pyth-Cross-Check (stärkstes Sicherheits-Narrativ fürs Judging).
12. **Annahme markiert**: `symbol [u8;12]` reicht für alle Marktnamen (längster M2-Name „CV-GOOGLONX" = 11); Anzeige-Metadaten leben off-chain in unserer Registry — on-chain nur der Schlüssel `market_id`.
---

# Kapitel: Index-/Orakel-Design — On-Chain-Publishing der Referenzrate und ihre Härtung

> Verfasst 01.09.2026. Grundlage: PERPS-RESEARCH.md, plan.md, MEASUREMENTS.md (Messungen 1–7), Live-Code des Workers (`apps/worker/src/pricing/*`), web3-equity-platform CLAUDE.md §7, trade[XYZ]-Doku, Pyth-Doku, sowie eine **eigene Read-only-RPC-Messung der Metall-Feeds (heute, Abschnitt 6)**. Produkt-Entscheidungen (Anchor v1, Peer-to-Pool/USDC-Vault, drei Markttypen M1/M2/M3, Hebel 5x offen / 2x Börse-zu) sind fix und werden hier nicht neu verhandelt.

## 0. Grundsatz

Die Orakel-Seite ist bei jedem Perp-Venue die Todesursache Nummer eins (SK Hynix: $57,4M Liquidationen durch EINEN anomalen Print; Ostium: $18–24M über einen kompromittierten Signer-Key; JELLY: ~$12M Vault-Schaden über dünne Spot-Pools; Mango: $116M über Self-Referencing-Collateral). Unser Design folgt deshalb drei Prinzipien:

1. **Die Maschine läuft schon.** Der Worker publisht bereits eine Referenzrate (On-Chain-Pyth 16 Live-Feeds + Finnhub delayed), hält Ampel mit Hysterese, Multiplikator inkl. Pending-Splits, Quotes 1k/10k/100k. Der neue `oracle-publisher` ist ein **Konsument dieser Maschine plus ein Tx-Sender** — kein zweiter Preis-Stack.
2. **Härtung on-chain, nicht nur off-chain.** Sprung-Gates, Drift-Circuit-Breaker, Band, Sequenz und Phasenmatrix werden **im Anchor-Programm erzwungen**. Ein gestohlener Publisher-Key kann den Index dann nicht mehr instant verschieben, sondern nur langsam „laufen lassen" — was Monitoring fängt (direkte Antwort auf Ostium).
3. **Ehrlichkeit vor Verfügbarkeit.** Wenn wir den Preis nicht kennen, sagt der Oracle-Account das (Phase `Halted`/`Closed`, `conf` breit, `updated_at` alt) — und das Perp-Programm handelt dann nicht, statt falsch zu handeln. Kein Wert wird erfunden, exakt wie in plan.md §3.3 („stale ⇒ kein Spread").

---

## 1. (a) OracleState: Account-Format

### 1.1 Accounts & PDAs

Zwei Account-Typen im Anchor-Programm (Arbeitstitel `ssc-oracle`; kann auch als Modul im Perp-Programm leben — eigenes Programm bevorzugt, damit das Perp-Programm den Oracle nur *liest* und die Update-Autorität sauber getrennt ist):

```
OracleConfig   PDA ["config"]                     — einmalig
OracleState    PDA ["oracle", market_id u16 LE]   — je Markt (~61 Stück zum Start:
                                                    16 Equity + 2–4 Metalle (M1),
                                                    43 Konvergenz (M2), 2 Pre-IPO (M3))
```

```rust
#[account]
pub struct OracleConfig {
    pub admin: Pubkey,             // Squads-Multisig (ab Tag 1, s. Abschnitt 7)
    pub publishers: [Pubkey; 3],   // v1: [worker_hot_key, default, default]
    pub min_publishers: u8,        // v1: 1 — Feld existiert für Stufe 2 (Median aus 2-of-3)
    pub paused: bool,              // globaler Kill-Switch (nur admin)
    pub bump: u8,
}

#[repr(u8)] pub enum MarketType  { IndexPerp, Convergence, PreIpo }        // M1 | M2 | M3
#[repr(u8)] pub enum MarketPhase { Open, Closed, Halted }                  // wie beauftragt
// „Overnight" ist KEINE eigene Phase: Overnight = Open + leverage_max_x10=20 + band aktiv.
// Die Phase trägt Handelbarkeits-Semantik; Hebel/Band/Staleness sind Datenfelder.

#[account]
pub struct OracleState {
    // Identität
    pub market_id: u16,
    pub market_type: MarketType,       // u8
    pub phase: MarketPhase,            // u8
    pub source: u8,                    // 0 pyth_onchain · 1 hermes · 2 finnhub ·
                                       // 3 jup_exec_quotes · 4 composite — ehrlich gelabelt
    pub bump: u8,

    // Preis (Pyth-Konvention: Festkomma + Exponent)
    pub price: i64,                    // M1/M3: Preis (expo z.B. -8)
                                       // M2: ABWEICHUNG in bp, signiert (expo -2 ⇒ 1/100 bp Auflösung)
    pub expo: i32,
    pub conf: u64,                     // Konfidenz/Band-Halbbreite, gleiche Skala wie price
    pub ewma_1m: i64,                  // on-chain gepflegte EWMA (τ=60s), s. 3.3 — Liquidations-Referenz
    pub prev_price: i64,

    // Zeit & Replay-Schutz
    pub publish_time: i64,             // Zeitstempel der QUELLE (unix s) — darf in Closed einfrieren
    pub prev_publish_time: i64,
    pub updated_at: i64,               // Clock::unix_timestamp beim WRITE — Liveness-Heartbeat.
                                       // Trennung publish_time/updated_at ist zentral: nur so ist
                                       // „Preis legitim eingefroren" von „Publisher tot" unterscheidbar.
    pub seq: u64,                      // strikt monoton +1 je Publish — Replay/Out-of-Order-Killer

    // On-chain erzwungene Härtung (Startwerte s. Tabelle 1.4; admin-nachjustierbar)
    pub max_jump_bps: u32,             // max. Sprung je Update relativ zu prev_price
    pub drift_limit_bps: u32,          // Circuit-Breaker: max. kumulierte Bewegung …
    pub drift_window_s: u32,           // … je Fenster; Überschreitung ⇒ phase=Halted (On-Chain-LULD)
    pub drift_anchor_price: i64,       // Fenster-Anker (Programm re-ankert nach Ablauf des Fensters)
    pub drift_anchor_ts: i64,
    pub band_center: i64,              // letzter RTH-Close (M1); Re-Anker bei Phasenwechsel
    pub band_width_bps: u32,           // ±Band um band_center; 0 = inaktiv (RTH). Herleitung s. 3.4

    // Konsumenten-Regeln (Perp-Programm liest, Oracle deklariert)
    pub leverage_max_x10: u16,         // 50 = 5.0x (RTH) · 20 = 2.0x (overnight/M2) · 25 = 2.5x …
    pub staleness_max_s: u32,          // je Markttyp, s. 1.4

    pub reserved: [u8; 32],            // Attestierung (source_hash) & Multi-Publisher kommen hierher
}
```

Größe ≈ 170 Bytes ⇒ Rent-exempt ≈ 0,002 SOL/Account, ~0,13 SOL einmalig für 61 Märkte. Off-chain hält eine neue Neon-Tabelle `market` das Mapping market_id ↔ underlying/token + Parametrisierung; eine Hypertable `oracle_publish` loggt jede publizierte Zeile (ts, market_id, price, conf, phase, seq, tx-sig) — das ist zugleich der Attestierungs-Grundstock (Abschnitt 7).

### 1.2 On-Chain-Prüfungen beim Publish (das Herzstück der Härtung)

`publish_batch(updates: Vec<PriceUpdate>)`, OracleState-PDAs als `remaining_accounts` in gleicher Reihenfolge. Je Update prüft das Programm — **jede Verletzung bricht die Tx ab**:

1. `signer ∈ config.publishers` und `!config.paused`.
2. `update.seq == state.seq + 1` (strikt). Damit **failt eine verspätet landende alte Tx on-chain** — ein alter Preis kann nie einen neueren überschreiben (wichtig, weil der Sender bewusst nicht blockierend bestätigt, s. 2.4).
3. `update.publish_time >= state.publish_time` und `<= now + 30s` (Skew-Schutz).
4. Sprung-Gate: `|price − prev_price| / prev_price ≤ max_jump_bps` (M2: absolute bp-Differenz). Ausnahme: der **erste** Publish nach `Closed→Open` (echter Wochenend-Gap muss durch; der Publisher hat ihn vorher durch die Quarantäne geschickt, s. 3.3).
5. Drift-Circuit-Breaker: wenn `now − drift_anchor_ts > drift_window_s` ⇒ Anker neu setzen; sonst wenn `|price − drift_anchor_price|/drift_anchor_price > drift_limit_bps` ⇒ **Programm setzt selbst `phase = Halted`** und akzeptiert den Preis nicht. Das ist LULD-Logik (Limit-Up/Limit-Down) on-chain in ~10 Zeilen.
6. Band-Gate (wenn `band_width_bps > 0`, d.h. außerhalb RTH): `|price − band_center|/band_center ≤ band_width_bps`. Herleitung 3.4.
7. EWMA-Pflege: `ewma_1m += (price − ewma_1m) · min(1, dt/τ)` mit τ=60s, dt aus `updated_at` — deterministisch, kein Ringpuffer.
8. Phasen-Matrix: `Open↔Closed` durch Publisher (Kalender); `→Halted` durch Publisher (Auto-Halt) oder Admin; `Halted→Open` durch Publisher erst nach `min_halt_s` (300 s) **und** bestandener Quarantäne, durch Admin jederzeit. `Closed↔Halted` nur Admin.

Admin-Instruktionen (nur Multisig): `set_params`, `set_phase`, `set_publishers`, `pause`. Alle Gates sind mit Anchor v1 + LiteSVM direkt unit-testbar (Quarantäne-, Band-, Seq-Fälle als Pflicht-Tests).

### 1.3 Semantik je Markttyp

| | M1 Index-Perp | M2 Konvergenz | M3 Pre-IPO |
|---|---|---|---|
| `price` bedeutet | Underlying-Kurs (TSLA in USD) | **Abweichung Wrapper vs. fair in bp**, signiert | liquiditätsgewichteter Wrapper-Composite (USD) |
| Quelle (`source`) | pyth_onchain (Fallback hermes/finnhub, laut gelabelt) | jup_exec_quotes (10k, beidseitig) | composite (Quotes + /price/v3) |
| fair value nötig? | nein (Index IST der Referenzkurs) | ja: `ref × multiplikator` je Token (bestehende Maschine, inkl. Pending-Splits) | nein (es gibt keinen Börsenkurs — der Composite ist der Index) |

### 1.4 Staleness-Regeln und Startparameter je Markttyp

Konsumenten-Regel überall: **maßgeblich ist `updated_at`** (Liveness), nicht `publish_time` — in `Closed` friert `publish_time` legitim ein, `updated_at` muss trotzdem per Heartbeat frisch bleiben. Startwerte (per Admin-Multisig nachjustierbar, nach Messung 8 — s. Abschnitt 6 — zu kalibrieren):

| Parameter | M1 Equity | M1 Metall | M2 | M3 |
|---|---|---|---|---|
| Publish-Kadenz (Ziel) | ereignisgetrieben, 5–10 s Tick (RTH) / 30 s (overnight) | 15–30 s (~23/5) | 60 s Ziel, Heartbeat 120 s | 60–120 s |
| `staleness_max_s` | 90 (RTH) / 240 (overnight) | 180 | 300 | 900 |
| Heartbeat in Closed | 300 s | 300 s | — (läuft 24/7) | — (läuft 24/7) |
| `max_jump_bps` | 100 | 100 | 50 (absolut) | 100 |
| Drift-Limit / Fenster | 500 bp / 5 min | 500 bp / 5 min | 200 bp / 15 min | 300 bp / 60 min |
| Band außerhalb RTH | ±2000 bp (= 1/5) | ±2000 bp | — (Caps statt Band) | — (breite conf) |
| `leverage_max_x10` | 50 RTH / 20 sonst | 50 / 20 | 20 | 20–30 |
| conf-Gate (Konsument) | conf/price ≤ 100 bp | ≤ 100 bp | dynamisch (3.5) | breit (500 bp) |

Konsumenten-Interface fürs Perp-Kapitel (verbindlich):
- **open/increase**: `phase==Open` ∧ `now−updated_at ≤ staleness_max_s` ∧ conf-Gate ∧ Hebel ≤ `leverage_max_x10`.
- **Liquidation**: nur `phase==Open` ∧ frisch ∧ Breach sowohl auf `price` **als auch** `ewma_1m` (ein einzelnes Update kann nie allein liquidieren — Defense-in-Depth zusätzlich zum Sprung-Gate).
- **Funding**: akkruiert nur in `Open` (M2/M3 sind faktisch 24/7 Open).
- In `Closed`/`Halted`: kein Handel, keine Liquidation; Collateral-Einzahlung (Margin-Nachschuss) bleibt immer möglich.

---

## 2. (a) Worker: neuer Job „oracle-publisher"

### 2.1 Einbau in die bestehende Architektur

Neuer Feature-Ordner `apps/worker/src/oracle/` nach dem Muster der bestehenden Domänen (CLAUDE.md-Architektur), als **LoopDef** (Dauerläufer wie `scheduler.loop.ts`), nicht als BullMQ-Repeat-Job — 5–10-s-Kadenz mit asynchroner Bestätigung passt nicht ins Repeat-Muster:

```
apps/worker/src/oracle/
  publisher.loop.ts      Takt 1 s; sammelt fällige Märkte, baut Batches, sendet
  index-m1.ts            pur: Quelle → gehärteter M1-Index (Quarantäne, Band, Phase)
  index-m2.ts            pur: exec-Quotes + fair value → Abweichung in bp (Median-Fenster)
  index-m3.ts            pur: Wrapper-Composite (gewichteter Median + EWMA)
  phase.ts               pur: Kalender + Quellen-Freshness + Halt-Signale → Phase/Hebel
  tx-sender.ts           Batch-Bau, Priority-Fee, Send + asynchrones Confirm-Polling
```

Die `index-*.ts` und `phase.ts` sind reine Funktionen (testbar wie `signals.ts`/`classify.ts`); IO bleibt dünn im Loop. Eingaben sind **ausschließlich bestehende Artefakte der Maschine**: `ref:<underlyingId>` (Redis, schreibt `pyth.job` alle 10 s), Quote-Cache `quoteKey(mint, side, size)` (schreibt `quotes.job`), `token_latest` (Preise/Liquidität), Multiplikator inkl. Pending (`token`-Zeile), Ampel-Status (Discovery-Hysterese), xStocks `isTradingHalted` (Client existiert).

### 2.2 Kadenz je Markttyp

- **M1 Hot-Core (16 Equities)**: ereignisgetrieben — publiziert, wenn `publish_time` der Quelle avanciert ist (Tick prüft alle 5–10 s; `pyth_poll_interval_s` steht auf 10 s, das ist die natürliche Kadenz; kein Publish identischer Daten außer Heartbeat). Effektive Kadenz = min(Quellen-Kadenz, Tick) — die tatsächliche Shard-1-Push-Frequenz für Equities ist noch zu messen (Messung 8).
- **M1 Metalle (XAU/XAG, optional XPT/XPD)**: gleicher Pfad, 15–30 s, Session ~Mo–Fr 23h (s. Abschnitt 6).
- **M2 (43)**: publiziert je Markt nach Abschluss einer Quote-Runde (beidseitig 10k), Ziel 60 s; Heartbeat 120 s auch ohne Änderung. **Achtung Budget**: die heutige `quotes.job`-Rechnung (Free-Tier ⇒ 3 Ultra-Calls je 15-s-Lauf) reicht dafür nicht — 43 Märkte × 2 Seiten / 60 s ≈ 1,4 RPS. Der **Jupiter-Developer-Plan (25 $/Monat, 10 RPS) ist Voraussetzung für M2 in voller Breite**; alternativ M2 zum Start auf die Top ~15 Wrapper begrenzen (offene Frage O1).
- **M3 (2)**: 60–120 s, EWMA-geglättet (τ 30–60 min) — Pre-IPO-Composites bewegen sich langsam, Glättung kostet dort nichts und filtert Einzel-Quote-Rauschen.

### 2.3 Batching & Tx-Bau

Eine `publish_batch`-Instruktion je Tx; pro Update ~40 Bytes Instruktionsdaten + 32 Bytes Account-Meta ⇒ **~20–25 Updates je Tx** (1232-Byte-Limit), CU ≈ 4k je Update ⇒ CU-Limit 120k je Tx. Alle zum Tick fälligen Märkte werden gemischt gebatcht (M1+M2+M3 in einer Tx, Überlauf in eine zweite). Der Publisher validiert jedes Update **lokal gegen dieselben Gates wie on-chain** (er kennt seq/prev/Band deterministisch) — on-chain-Rejects treten dann nur bei Races oder Angriffen auf; failt eine Batch-Tx, wird LAUT geloggt und einzeln nachgesendet, um den Verursacher zu isolieren.

Priority-Fees: `getPriorityFeeEstimate` (Helius) über die betroffenen Accounts, Floor 1.000 µLamports/CU, Cap 100.000 µLamports/CU (Kostenkontrolle); Eskalation nur bei wiederholtem Nicht-Landen. Unsere Accounts sind unkontendiert — wir brauchen keine Spitzengebote.

### 2.4 Send/Confirm-Muster (Lehre aus web3-equity-platform §7)

Regel von dort übernommen: **niemals** Anchors `.rpc()`/`provider.sendAndConfirm()` (signatureSubscribe-Falle), sondern das `sendAndConfirmPolling`-Muster — aber angepasst, weil ein Oracle-Publisher nicht 120 s blockierend warten darf:

1. Tx bauen mit frischem Blockhash (+ `lastValidBlockHeight` merken), `skipPreflight: true`, `maxRetries: 0` (kein RPC-seitiges Re-Broadcast — ein alter Preis darf nicht später landen; das on-chain-`seq` fängt den Rest).
2. Senden, Signatur in eine In-Memory-Pending-Liste; **der Loop läuft sofort weiter**.
3. Ein Begleit-Ticker pollt alle 3 s `getSignatureStatuses` gebatcht über alle Pending-Signaturen (das Polling-Muster aus §7, nur nebenläufig).
4. Nicht gelandet bis `lastValidBlockHeight`? Verwerfen — **kein Retry derselben Tx**; der nächste Tick publiziert ohnehin frischere Daten mit demselben seq (das noch nicht verbraucht ist).
5. Boot/Recovery: beim Start alle OracleState-Accounts lesen (1 `getMultipleAccounts`-Call) und seq/prev von dort übernehmen — **die Chain ist die einzige seq-Wahrheit**, nie ein lokaler Zähler.

### 2.5 Kosten-Schätzung (Mainnet-Perspektive; Devnet ≈ 0 via Faucet)

Tx-Zahl = Ticks (Batching!), nicht Märkte × Ticks:

| Regime | Rechnung | Tx/Tag |
|---|---|---|
| M1 RTH (6,5 h, ereignisgetrieben 10–30 s effektiv) | 6,5h × 120–360 | ~800–2.300 |
| M1 overnight (17,5 h, 30 s) | 17,5h × 120 | ~2.100 |
| M1 Wochenend-Heartbeat (300 s) | 288/Tag | ~300 |
| M2+M3 24/7 (60-s-Runden, 45 Märkte ⇒ 2 Tx/Runde) | 1.440 × 2 | ~2.900 |
| **Summe (Werktag / Wochenende)** | | **~5.800–7.300 / ~3.200** |

Kosten je Tx: 5.000 Lamports Basis-Signatur + ~500–5.000 Lamports Priority (120k CU × 1–40k µLamports/CU) ≈ 6.000–10.000 Lamports. **⇒ ~0,04–0,07 SOL/Tag ≈ 1,2–2 SOL/Monat** (~150–400 USD je nach SOL-Kurs), dominiert von der Basisgebühr. Stellschrauben: overnight 60 s, M2-Heartbeat nur bei Änderung ⇒ ~0,8 SOL/Monat. Rent einmalig ~0,2 SOL. Für den Hackathon (Devnet) fallen keine echten Kosten an; die Zahl gehört trotzdem ins Pitch-Deck (Betriebskosten-Ehrlichkeit).

---

## 3. (b) Manipulations-Härtung

### 3.1 Bedrohungsmodell — vier bezahlte Lektionen, vier Antworten

| Vorfall | Mechanik | Unsere strukturelle Antwort |
|---|---|---|
| **SK Hynix 11/2025** ($57,4M): EIN anomaler Pre-Market-Print (−28,7 % auf Koreas NXT) wurde ungefiltert Oracle-Preis | dünne Nebensession, Single-Print-Akzeptanz | Sprung-**Quarantäne** (3.3): kein einzelner Print wird je Index; Off-RTH nur mit 2x + Band; conf-Gate; deckungsgleich mit unserer Messung 3 („dünne Quellen sind als Orakel toxisch") |
| **JELLY 03/2025** (~$12M HLP): Spot auf dünnen DEX-Pools gepumpt, Vault erbte die Gegenseite; Oracle am Ende manuell überschrieben | Mid-/Last-Preis dünner Pools als Index; Governance-Override | M2-Index **nur aus exec-Preisen** auf echter Tiefe (3.5); Ampel-Gate; OI-Caps relativ zur gemessenen Tiefe; **kein** diskretionärer Preis-Override — Admin kann nur halten/parametrisieren, nie einen Preis setzen |
| **Mango 10/2022** ($116M): eigenen Marktpreis gepumpt, dagegen geliehen | Self-Referencing: Venue-Preis fließt in Collateral/Index | Unser Perp-Handel fließt **nie** in den Index (Quellen: Pyth/Jupiter/Finnhub, alle extern); xStocks-Collateral (Stretch) zu `fair × Haircut` mit Deposit-Caps, nie zum eigenen Markt bewertet; Gewinn-Auszahlung erst nach Settlement-TWAP |
| **Ostium 07/2026** ($18–24M): kompromittierter Stork-Signer-Key | Ein Key = sofortige Katastrophe | On-chain-Gates begrenzen den Schaden pro Zeit (3.3): gestohlener Key kann den Preis nur ≤ drift_limit bewegen, dann Auto-Halt; Publisher-Key (hot) ≠ Admin (Multisig); Watchdog rechnet unabhängig nach (3.6) |

### 3.2 Pipeline-Gates (Quelle → Index), je Update

1. **Authentizität**: M1 liest den Pyth-Push-Oracle — dessen Receiver verifiziert Wormhole-Signaturen und akzeptiert nur monoton neuere publish_times; Dritte können nur *echte, frischere* Pyth-Daten pushen, keine falschen. Cross-Shard-Auswahl **nach frischester publish_time** (nie feste Shard-Präferenz — der Scan in Abschnitt 6 zeigt auf Shard 0 einen 6 Tage alten XAU-Preis 6 % neben dem Markt; die bestehende Staleness-Prüfung fängt das, die Auswahllogik in `pyth-onchain-source.ts` ist von „Shard 1, dann 0" auf „frischeste von beiden" umzustellen).
2. **conf-Gate**: `conf/price > max_conf_ratio_bps` (Config existiert: 100 bp) ⇒ Wert gilt als verdächtig: letzten guten Wert halten, publizierte `conf` altersproportional aufweiten, nicht den neuen Preis übernehmen.
3. **Median-/EWMA-Fenster**: M1 RTH braucht **kein** zusätzliches Zeit-Median — Pyth aggregiert bereits viele Publisher und liefert conf; zusätzliche Glättung würde nur Lag erzeugen. Stattdessen greift die Quarantäne (3.3). M2: **Median der letzten 3 Quote-Runden** (~3 min Fenster) — robust gegen eine einzelne schlechte Runde. M3: gewichteter Median über die Wrapper + EWMA τ 30–60 min. On-chain läuft zusätzlich überall die `ewma_1m` als Liquidations-Referenz mit (1.2 Punkt 7).

### 3.3 Sprung-Quarantäne + On-Chain-LULD (die SK-Hynix-Antwort)

Publisher-seitig: springt die Quelle um mehr als `max_jump_bps` gegenüber dem letzten akzeptierten Wert, wird der neue Wert **nicht** publiziert, sondern quarantänisiert: der alte Wert bleibt stehen (conf weitet sich), und erst wenn **3 aufeinanderfolgende Quellen-Updates** jenseits der Schwelle liegen und untereinander konsistent sind (±100 bp), wird der Sprung akzeptiert — ein echter Gap kommt so mit ~30–90 s Verzögerung durch, ein einzelner anomaler Print kommt **nie** durch. Genau das hätte SK Hynix verhindert. On-chain doppelt der Drift-Circuit-Breaker das ab (1.2 Punkt 5): mehr als 500 bp kumulierte Bewegung in 5 min ⇒ `Halted` für ≥ 5 min mit Re-Anker — das Spiegelbild der LULD-Halts echter Börsen, und zugleich die Blast-Radius-Begrenzung für einen gestohlenen Key: maximal ~5 % Indexbewegung bis zum Zwangs-Halt.

### 3.4 Bounding-Band ±1/Hebel — Herleitung (XYZ-Modell)

Bei Hebel L ist die Initial Margin 1/L des Notionals; eine Mark-Bewegung um 1/L gegen die Position verzehrt die Margin exakt vollständig. Hält man den Index außerhalb der Referenzsession in einem Band **±(1/L_max)** um den letzten extern verifizierten Preis (unser `band_center` = letzter RTH-Close), dann liegt der Liquidationspreis jeder mit ≤ L_max eröffneten, voll marginierten Position **außerhalb des Bandes** — sie kann durch Off-Hours-Preise allein nicht liquidiert werden. trade[XYZ] setzt exakt das um („Discovery bounds restrict the mark price within ±(1/max leverage)"; Positionen mit Liq-Preis außerhalb der Bounds sind während deren Geltung nicht liquidierbar) und ratchet das Band bei echten Moves nach. Für uns: L_max = 5 ⇒ **Band ±20 % um den RTH-Close, aktiv in der Overnight-Session** (phase Open, Hebel 2x). Wir übernehmen v1 **ohne** Ratcheting: unsere Overnight-Quelle ist echte Blue-Ocean-Preisbildung (kein internes Orderbuch wie bei XYZ), das Band ist bei uns Sicherheitsnetz, nicht Discovery-Korridor. Verlässt die Quelle das Band legitim (extrem selten: >20 % overnight), publiziert der Worker nicht mehr, der Markt geht `Halted`, Admin-Alarm — ehrlicher Stillstand statt gedeckelter Lüge. Ratcheting ist die v2-Antwort, falls Messdaten zeigen, dass das zu oft triggert.

### 3.5 M2-Spezifika: Index NUR aus exec-Preisen + Liquiditäts-Gate + Ausfallpfad

- **Definition**: `dev_bps = 10^4 × (execMid10k − fair) / fair` mit `execMid10k = (execBuy10k + execSell10k)/2` und `fair = ref × multiplikator` (bestehende Maschine, inkl. Pending-Splits — CF-Benchmarks-validierte Mechanik). Der Kauf-exec liegt über, der Verkaufs-exec unter dem wahren Mid; das Mittel neutralisiert den Impact erster Ordnung. **Nie** Pool-Mid oder Last-Trade: ein Mid ist mit einer Dust-Order malbar, ein exec-Preis auf 10k-Tiefe (inkl. RFQ-Liquidität, die ein On-Chain-Angreifer gar nicht sieht) nur durch echtes Bewegen echter Liquidität — Manipulationskosten ∝ Tiefe. Das ist die JELLY-Lehre in eine Formel gegossen. **Lücke im Bestand**: `quotes.job` quotet heute nur die Buy-Seite (`USDC → Token`); für M2 braucht es die Sell-Seite (10k Token → USDC) für die 43 Wrapper — kleiner Umbau, aber Budget-relevant (O1).
- **Mindest-Liquiditäts-Gate**: M2-Markt existiert nur für Ampel-`liquid` (heute 43; Schwellen aus Config: liq ≥ $25k, ≥ 10 Trader/24h, 10k-Impact ≤ 150 bp). Die bestehende **Hysterese** (3 Läufe bergauf / 8 bergab) verhindert Markt-Flattern. Ampel-Demote ⇒ Markt `Halted` + Wind-down (Admin kündigt Settlement zu TWAP an — Abwicklung im Perp-Kapitel; wichtig hier: es gibt **keinen** Handel gegen einen degradierten Index).
- **conf dynamisch**: `conf_bps = max(halber exec-Spread, Fenster-Dispersion, Alterskomponente)` — wird der Spread breit oder die Quotes uneins, sieht das Perp-Programm das und verweigert Opens.
- **Quote-Ausfall** (keine Route / Jupiter down / Rate-Limit): letzten Median halten, conf linear mit dem Alter aufweiten, nach `staleness_max_s` (300 s) ⇒ Auto-`Halted`. Kein Fallback auf Mid, kein Erfinden — exakt die Fail-safe-Philosophie der Plattform.
- **Caps**: OI-Cap je M2-Markt als Vielfaches der gemessenen 10k-Tiefe (Start: OI ≤ 20 × Tiefe@150bp, konservativ; Kalibrierung im Perp-Kapitel). Zweck: der Profit aus dem Verschieben der Abweichung um X bp × OI muss kleiner sein als die Kosten, echte Pools um X bp zu bewegen. Zusätzlich Settlement/Funding auf Stunden-TWAP der Abweichung — kurzes Drücken des Index lohnt dann nicht.

### 3.6 M3-Spezifika + Watchdog

M3-Composite: liquiditätsgewichteter **Median** der Wrapper-Preise (exec-10k wo vorhanden, sonst /price/v3 mit conf-Aufschlag), Gewichts-Cap je Wrapper (max 60 %), Ausreißer > X % vom gewichteten Median werden gewichtsgedeckelt; EWMA τ 30–60 min; conf = Dispersion zwischen den Wrappern (die bei SPCX die drei Rechtskonstrukte ehrlich sichtbar macht). Ob rechtlich bestrittene SPV-Wrapper (PreStocks-Vorfall) in den Index dürfen, ist Produktfrage → O5.

**Watchdog** (kleiner separater Job, gern zweite Railway-Instanz): rechnet die Indizes unabhängig aus denselben öffentlichen Quellen nach, vergleicht mit dem On-Chain-Stand, alarmiert bei |Δ| > Toleranz oder seq-Stillstand. Ohne Watchdog wären die On-Chain-Gates nur halb so viel wert — sie kaufen Zeit, der Watchdog nutzt sie.

---

## 4. (c) Marktphasen-Logik

### 4.1 Ehrliche Erkennung von open/closed/halted

**Wichtiger Messbefund zuerst**: „Pyth stale = Börse zu" (plan.md §3.3) gilt für die 16 On-Chain-Feeds **nicht mehr** — beide Messpunkte (31.08. ~21:00 UTC nachbörslich, 01.09. ~00:40 UTC Overnight) zeigten live gepushte Preise; Pyth speist die US-Equities inzwischen 24/5 über den Blue-Ocean-Deal (PERPS-RESEARCH §2). Frische allein sagt also nicht mehr „offen". Deshalb Drei-Signal-Erkennung in `phase.ts`:

```
calendarPhase = NYSE-Kalender, rein deterministisch (UTC, DST-Regel, ~15 Feiertage/Jahr
                als Konstante im Code): rth | extended(24/5-Fenster) | weekend
sourceFresh   = publish_time-Alter der besten On-Chain-Pyth-Quelle < 90 s (RTH) / 240 s
haltSignal    = xStocks isTradingHalted (Poll alle 5 min; Client existiert)
             ∨ (calendarPhase==rth ∧ Finnhub-Quote-Zeitstempel friert > 10 min ein)   // Einzelwert-Halt-Verdacht
             ∨ Quarantäne/Drift-Breaker aktiv

phase  = haltSignal            → Halted
       : calendarPhase==weekend→ Closed   (M1; Metalle analog mit Metall-Session Fr ~21:00 → So ~22:00 UTC)
       : sourceFresh           → Open     (leverage 50 wenn rth, sonst 20 + Band aktiv)
       : sonst                 → Halted   (Kalender sagt offen, Quelle tot ⇒ wir WISSEN den Preis nicht — LAUT loggen)
```

Ehrlichkeits-Invarianten: nie `Open` behaupten, wenn die Quelle steht; nie liquidieren in `Closed`/`Halted`; Einzelwert-Halts (LULD, News-Halts) können wir nicht perfekt erkennen — xStocks-Flag + Finnhub-Freeze sind unsere zwei Signale, das Restrisiko wird dokumentiert, nicht versteckt. Finnhub-Budget dafür: 16 Ticker / 5 min — trivial neben dem bestehenden `delayed-refs`-Budget.

### 4.2 Hebel-Stufen 5x→2x on-chain durchsetzen

Der Oracle **publiziert** `leverage_max_x10` als Datenfeld (50 in RTH, 20 sonst), das Perp-Programm **erzwingt** es bei jedem open/increase — der Hebel-Switch ist damit on-chain, nicht UI-Kosmetik. Bestehende Positionen: eine Position > 2x effektivem Hebel zum RTH-Close wäre mit „2x Börse-zu" unehrlich abgedeckt. Deshalb (Ostium-Muster, dort Auto-Flat 15:45 ET): ab **T−15 min vor RTH-Close** reduziert ein Keeper Positionen mit effektivem Hebel > 2x partiell auf 2x (Preis ist da noch live und frisch), mit Vorwarnung im UI ab T−60. Details (Reihenfolge, Gebühr, Teilschließungslogik) gehören ins Perp-Kapitel; der Oracle liefert dafür Phase + Countdown (`calendarPhase` ist deterministisch, das UI kann T−60 exakt anzeigen).

### 4.3 Wochenend-Regeln je Markttyp — Entscheidung gegen die vier Modelle

**M2 und M3 laufen 24/7 durch** — trivial richtig: das Objekt (Wrapper) handelt durchgehend, der Index entsteht durchgehend aus echten exec-Preisen. Für M2 gilt am Wochenende: die fair-Seite friert am Freitag-Close ein, die Wrapper-Seite lebt weiter — die publizierte Abweichung ist dann exakt die **Wochenend-Basis** (Wrapper-Prämie/-Discount vs. letztem Close). Das ist keine Schwäche, sondern das Produkt: der einzige Markt, auf dem man dieses öffentlich beobachtbare, bisher nicht handelbare Signal handeln kann. An den RTH-Übergängen 13:30/20:00 UTC (empirisch die gefährlichsten Momente) gilt: conf-Aufweitung + open-Sperre T−2 bis T+3 min (kein Transition-Sniping).

**M1 — Bewertung der vier Modelle aus PERPS-RESEARCH §2:**

1. *XYZ-intern (24/7-EWMA übers eigene Orderbuch)*: für uns **nicht verfügbar** — Peer-to-Pool hat kein Orderbuch, es gäbe keine interne Preisbildung, die man EWMAen könnte. (Das Band-Werkzeug daraus übernehmen wir trotzdem, s. 3.4.)
2. *Ostium (zu + Overnight-Cap)*: passt strukturell — mit einer wichtigen Verbesserung: Ostium schließt auch die Overnight-Zeit, wir **haben** dort eine echte Quelle (Blue-Ocean-gespeiste Pyth-Feeds, gemessen).
3. *Vest (24/7 gegen 1 % Weekend-Fee)*: setzt einen Offchain-Hedge-Desk voraus — haben wir nicht, wollen wir nicht behaupten.
4. *Kraken/CF (Wrapper als Index)*: importiert die dünne Wochenend-Liquidität der Wrapper in den **M1**-Index — exakt die JELLY-Angriffsfläche, und es widerspricht der M1-Definition (Index = fairer Wert, nicht Wrapper). Als *eigene Märkte* ist diese Idee bei uns M2/M3 — sauber getrennt statt vermischt.

**Entscheidung M1**: **24/5 handeln, Wochenende hart zu.** Konkret: RTH `Open` 5x → Overnight `Open` 2x + Band ±20 % (Quelle live, aber dünn — SK-Hynix-Regime, deshalb Quarantäne + Band + halber Hebel) → Wochenende (Fr 20:00 ET bis So 20:00 ET) `Closed`: Referenz eingefroren, **kein Handel, auch kein reduce-only**, Funding pausiert, Liquidationen pausiert, Margin-Nachschuss jederzeit möglich. Begründung gegen Weekend-reduce-only: Handel gegen einen eingefrorenen Preis ist eine **Gratis-Option gegen den LP-Vault** — wer die Wochenend-News kennt, entlädt Verlustpositionen zum Freitagspreis, der Vault kauft wissentlich veraltete Risiken (adverse Selektion, die Vest mit genau dafür kassierten 1 % bepreist). Und reduce-only gegen einen Wrapper-abgeleiteten Wochenendpreis hieße, die komplette M2-Maschinerie als M1-Index zu verkleiden — für empirisch ~8 % Wochenendvolumen holen wir uns die dünnste Liquidität als Angriffsfläche ins wichtigste Produkt. Der Montags-Gap ist durch die 2x-Deckelung beim Close strukturell getragen (2x überlebt bis ±50 %). Weekend-reduce-only mit Vest-artiger Fee bleibt als v1.1-Option notiert (O4).

---

## 5. (d) Devnet-Setup

**Prinzip: Mainnet lesen, Devnet schreiben.** Die Preiswahrheit kommt weiter von Mainnet (On-Chain-Pyth via Helius, Jupiter-Quotes, Finnhub) — publiziert wird auf Devnet-Oracles. Damit ist die Demo „echt": Judges sehen live die realen TSLA/XAU-Preise und reale Wrapper-Abweichungen auf Devnet-Accounts.

1. **Programme**: `ssc-oracle` (+ Perp-Programm des anderen Kapitels) via Anchor v1 auf Devnet; Bootstrap-Skript legt OracleConfig + ~61 OracleState-Märkte an (market-Tabelle als Quelle). Gate-Logik (seq/Sprung/Band/Drift/Phasen) mit LiteSVM-Tests abgedeckt, bevor irgendetwas deployt wird.
2. **Worker-Erweiterung**: neue Env-Variablen `ORACLE_CLUSTER=devnet`, `ORACLE_RPC_URL` (Helius-Devnet), `ORACLE_PUBLISHER_KEYPAIR` (nur serverseitig, nie NEXT_PUBLIC_ — Konvention). Read-Pfad (`HELIUS_RPC_URL`) bleibt unverändert Mainnet. `tx-sender.ts` spricht ausschließlich `ORACLE_RPC_URL`.
3. **Gas**: Balance-Wächter im Publisher-Loop: Publisher-Key < 1 SOL ⇒ `requestAirdrop` (Devnet-Tageslimits reichen locker — Verbrauch ~0,05 SOL/Tag).
4. **Mock-USDC**: eigener Mint (6 Decimals, Mint-Authority beim Worker-Key), statt des generischen Devnet-USDC — kein externes Faucet-Limit in der Demo. Faucet-Flow: UI-Button „10.000 USDC holen" → `POST /api/faucet` (Rate-Limit je Wallet+IP, z. B. 3×/Tag) → Worker mintet an die Wallet. Damit füllen Judges in einem Klick Margin UND LP-Vault-Einlage.
5. **Mock-Wrapper-Mints (nur für den Collateral-Stretch)**: Token-2022-Mints **mit ScaledUiAmount-Extension**, deren Multiplikator ein täglicher Sync-Job vom Mainnet-Original spiegelt (Decoder existiert und ist bewiesen — Messung 1). Damit ist `Collateral = fair × Haircut` inkl. Multiplikator-Pfad end-to-end demonstrierbar — das zeigt sonst niemand. Faucet analog USDC.
6. **Devnet-Besonderheiten**: Bestätigung wie gehabt per Polling (die §7-Lehre gilt auf Devnet erst recht — manche Devnet-RPCs können kein signatureSubscribe); Priority-Fees minimal; gelegentliche Devnet-Resets einkalkulieren (Bootstrap-Skript idempotent halten).

---

## 6. (e) Messbefund: Pyth-Metall-Feeds on-chain — **BESTANDEN, Gold/Silber ab Tag 1 möglich**

**Methode** (heute, 01.09.2026 ~19:04 UTC, RTH; nur lesend über `HELIUS_RPC_URL` aus `.env.local`): Feed-IDs keyless über die Hermes-Suche (`/v2/price_feeds` — der einzige Hermes-Pfad ohne Key, Messung 5), PDA `[shard u16 LE, feed_id]` gegen `pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT`, PriceUpdateV2-Decoder identisch zu `shared/solana/pyth-onchain.ts`, Shards 0–3, **zwei Scans im Abstand von 45 s** (Bewegungsbeweis), BTC als Kontrollfeed wie in Messung 6. Skript (außerhalb des Repos, da reines Design-Mandat): `/private/tmp/claude-501/…/scratchpad/metal-feed-scan.mjs` — Empfehlung: als `scripts/measure/measure-8-metals.ts` ins Repo übernehmen.

**Ergebnis:**

| Feed | Shard 0 | Shard 1 | Bewegung in 45 s (Shard 1) |
|---|---|---|---|
| XAU/USD (Gold) | Konto existiert, **6 Tage alt** (26.08., $4.596 — ~6 % neben dem Markt!) | **LIVE**: age 0,3 min, $4.330,21, conf 0,2 bp | publish_time +49 s, Preis bewegt |
| XAG/USD (Silber) | Konto existiert, **60 Tage alt** (03.07.) | **LIVE**: age 0,4 min, $64,12, conf 2,0 bp | +44 s, bewegt |
| XPT/USD (Platin) | kein Konto | **LIVE**: age 0,3 min, conf 5,7 bp | +31 s, bewegt |
| XPD/USD (Palladium) | kein Konto | **LIVE**: age 0,6 min, conf 8,6 bp | +65 s, bewegt |
| BTC (Kontrolle) | live | live | bewegt — Methode valide |

Shards 2/3: keine Konten. Beide Scans mit `feedIdMatch=true`, Update-Takt Shard 1 empirisch ~30–65 s.

**VERDIKT: JA — Gold- und Silber-Perps (M1) gehen ab Tag 1**, aus derselben Quelle und demselben Code-Pfad wie der Equity-Hot-Core (Shard 1); Platin/Palladium als Gratis-Beifang möglich. Drei Konsequenzen: (1) Die Shard-Auflösung muss auf „frischeste publish_time über Shard 0+1" umgestellt werden — ein Fallback auf Shard 0 nach fester Reihenfolge würde bei XAU einen 6 Tage alten, dekodierbaren Preis erwischen (die Staleness-Prüfung fängt das heute schon, aber die Auswahl soll gar nicht erst dort landen). (2) Metalle haben eine eigene Session (~Fr 21:00 → So 22:00 UTC zu) → eigener Kalender in `phase.ts`. (3) **Abhängigkeits-Ehrlichkeit**: Pyth sponsert offiziell Shard-0-Feeds (Krypto); die frischen Equity-/Metall-Konten auf **Shard 1 pflegt ein unbekannter Dritter** — Pushing ist permissionless, die Daten sind signiert und damit nicht fälschbar, aber der Pusher kann jederzeit aufhören (die 23 eingeschlafenen Equity-Konten aus Messung 6 beweisen, dass Pusher aufhören). Unsere Antwort ist kein Beten, sondern Semantik: Quelle schläft ein ⇒ `Halted` (ehrlich), Finnhub-delayed als gelabelter Notnagel, plus **Messung 8** (7-Tage-Logger der Shard-1-Push-Kadenz für die 16+4 Feeds) zur Kalibrierung der `staleness_max_s`-Werte — offene Aufgabe O2.

---

## 7. (f) Zentralisierungs-Ehrlichkeit & Roadmap

**Klartext für Pitch und Doku**: v1 ist ein **Single-Publisher-Oracle mit einem Hot-Key auf Railway** — dieselbe Grundkonstruktion, mit der Ostium $24M verloren hat, und HIP-3-Deployer betreiben ihre Oracles genauso selbst (mit $30M Stake als Haftung, die wir nicht haben). Wir verstecken das nicht, wir begrenzen es strukturell und bauen es ab:

- **Stufe 0 (Hackathon, ab Tag 1)**: Trennung Publisher-Key (hot, kann NUR innerhalb der Gates publizieren) vs. Admin (Squads-**Multisig 2/3**, kalt: Parameter, Halts, Publisher-Rotation). Blast-Radius on-chain begrenzt: max ~5 % Indexbewegung bis Auto-Halt (3.3), keine Admin-Instruktion kann einen Preis setzen. Watchdog rechnet unabhängig nach. Publisher-Code Open Source; **jeder Indexpreis ist öffentlich herleitbar** (Quellen + Formeln + `oracle_publish`-Log) — unsere Anti-Positionierung gegenüber undokumentierten RWA-Preisquellen (Pacifica) ist hier Feature.
- **Stufe 1 (Q4 2026) — Attestierung**: je Publish zusätzlich ein `source_hash` (keccak über rohe Pyth-Account-Daten / Quote-Responses) ins reserved-Feld + Rohdaten-Archiv (DB→IPFS). Jeder kann ex-post prüfen, dass der publizierte Index aus den behaupteten Quellen folgt.
- **Stufe 2 — Multi-Publisher**: `publishers[3]` auf getrennter Infrastruktur (Railway + Fly + Hetzner), `min_publishers=2`, Programm akzeptiert einen Preis erst bei 2-of-3-Konsistenz innerhalb Toleranz. Ein kompromittierter Key ist damit neutralisiert (die Ostium-Klasse von Vorfällen stirbt hier).
- **Stufe 3 — Dezentralisierung**: permissionless Publisher-Set mit Stake/Slashing oder Einbringung als externer Feed (Pyth-/Switchboard-Integration), sobald die Ökonomie es trägt; Fernziel ist der B2B-Risiko-Layer aus PERPS-RESEARCH (impact-gewichtete, manipulationsresistente Feeds als Zulieferung) — dieses Kapitel ist dessen technisches Fundament.

---

## 8. Quellen (Web-Recherche dieses Kapitels)

- trade[XYZ] Docs — [Discovery Bounds](https://docs.trade.xyz/perp-mechanics/discovery-bounds) (±(1/max leverage), Ratcheting, Liq-Schutz), [Mark Price](https://docs.trade.xyz/perp-mechanics/mark-price)
- Pyth Developer Hub — [Push Feeds](https://docs.pyth.network/price-feeds/core/push-feeds), [Solana Push Feeds](https://docs.pyth.network/price-feeds/core/push-feeds/solana) (Sponsoring Shard 0, Heartbeat/Deviation), [Price Pusher](https://www.npmjs.com/package/@pythnetwork/price-pusher) (Pushing permissionless), [Pull-Integration Solana](https://docs.pyth.network/price-feeds/core/use-real-time-data/pull-integration/solana)
- Messari/Blockworks — [Price Discovery in Hyperliquid's Weekend Markets](https://messari.io/report/weekend-trading-evidence-of-price-discovery-in-hyperliquid-s-weekend-markets)
- Vorfälle & Marktmodelle: PERPS-RESEARCH.md (SK Hynix, Ostium/Stork, JELLY, Vier-Modelle-Vergleich) — dort mit Originalquellen belegt.
### Kapitel-2-Entscheidungen

1. **Eigenes kleines Oracle-Programm (`ssc-oracle`) statt Oracle-Logik im Perp-Programm** — saubere Trennung von Update-Autorität und Konsument; Perp liest nur.
2. **Ein OracleState-PDA je Markt (`["oracle", market_id u16]`), ~170 B, Pyth-Preiskonvention (i64+expo)** — vertrautes Format für Auditor/Judges, M2-Abweichung in bp passt signiert hinein.
3. **`publish_time` (Quelle) und `updated_at` (Write/Heartbeat) als getrennte Felder** — nur so ist „legitim eingefroren" von „Publisher tot" unterscheidbar; Konsumenten-Staleness hängt an `updated_at`.
4. **Härtung on-chain erzwungen (seq strikt +1, Sprung-Gate, Drift-Circuit-Breaker→Auto-Halt, Band, Phasen-Matrix)** — gestohlener Publisher-Key kann max ~5 %/5 min bewegen statt instant alles (Ostium-Lehre); Admin kann nie einen Preis setzen (JELLY-Override-Lehre).
5. **Phase-Enum bleibt bei 3 Werten (Open/Closed/Halted); „Overnight" = Open + leverage_max=2x + Band aktiv** — Phase trägt Handelbarkeits-Semantik, Hebel/Band sind Datenfelder; kein 4. Zustand nötig.
6. **Sprung-Quarantäne: kein Einzel-Print wird je Index, echter Gap braucht 3 konsistente Quellen-Updates (~30–90 s Verzögerung)** — direkte SK-Hynix-Antwort.
7. **Band ±20 % (=1/L_max bei 5x) um den RTH-Close in der Overnight-Session, v1 ohne XYZ-Ratcheting** — Herleitung: Mark-Bewegung 1/L verzehrt die Initial Margin exakt; Band hält Liq-Preise außerhalb; unsere Overnight-Quelle ist echt, Band ist Sicherheitsnetz.
8. **M2-Index = (execBuy10k+execSell10k)/2 vs. fair, Median über 3 Quote-Runden, NIE Mid** — Manipulationskosten ∝ echte Tiefe (JELLY-Lehre); Quote-Ausfall ⇒ halten→conf aufweiten→Auto-Halt nach 300 s.
9. **M1-Wochenende: hart zu (kein reduce-only), 24/5 sonst offen (RTH 5x / Overnight 2x)** — reduce-only gegen eingefrorenen Preis ist eine Gratis-Option gegen den LP-Vault (adverse Selektion); Overnight können wir dank gemessener 24/5-Pyth-Feeds ehrlich bedienen; Ostium-Modell verbessert, XYZ-intern unmöglich (kein Orderbuch), Vest braucht Hedge-Desk, Kraken-Modell wäre JELLY-Angriffsfläche im M1.
10. **„2x Börse-zu" wird durchgesetzt via Keeper-Deleverage auf 2x ab T−15 vor RTH-Close** (Ostium-Auto-Flat-Muster) — sonst wäre die Hebel-Stufe eine Illusion; Hebel-Check selbst on-chain über publiziertes `leverage_max_x10`.
11. **Publisher als LoopDef mit ereignisgetriebenem Publish + Batching (~20–25 Updates/Tx) + nicht-blockierendem sendAndConfirmPolling (skipPreflight, maxRetries 0, kein Retry alter Daten — seq fängt Nachzügler)** — §7-Lehre aus web3-equity-platform, oracle-tauglich gemacht; Kosten ~1,2–2 SOL/Monat Mainnet, Devnet ~0.
12. **Shard-Auswahl nach frischester publish_time statt fester Reihenfolge** — Scan zeigte auf Shard 0 einen 6 Tage alten XAU-Preis 6 % neben dem Markt.
13. **Gold/Silber-Perps ab Tag 1: JA** — eigene RPC-Messung heute: XAU/XAG (+XPT/XPD) live auf Shard 1, age <1 min, conf 0,2–8,6 bp, Update-Takt ~30–65 s, Bewegungsbeweis über 2 Scans.
14. **Devnet: Mainnet lesen / Devnet schreiben; eigener Mock-USDC-Mint mit Faucet-Endpoint; Mock-Wrapper als Token-2022 mit gespiegeltem ScaledUiAmount-Multiplikator** — Demo zeigt echte Preise und den Multiplikator-Collateral-Pfad end-to-end.
15. **Zentralisierung offen deklariert: Stufe 0 Hot-Key+Squads-Multisig+Watchdog → Attestierung (source_hash) → 2-of-3-Multi-Publisher → dezentral** — `reserved`-Feld und `publishers[3]`/`min_publishers` sind dafür bereits im Account-Layout.
### Kapitel-2-Offene-Fragen

O1 (Armin, Kosten/Scope): M2 in voller Breite (43 Märkte, 60-s-Kadenz, beidseitige 10k-Quotes) braucht den Jupiter-Developer-Plan (25 $/Monat, 10 RPS) — Free-Tier trägt nur ~Top-15. Plan kaufen oder M2 zum Start beschneiden? Zusätzlich nötig: kleiner Umbau von quotes.job (heute nur Buy-Seite).
O2 (Messung vor Parametrierung): Messung 8 — 7-Tage-Logger der Shard-1-Push-Kadenz für die 16 Equity- + 4 Metall-Feeds (Skript-Vorlage liegt im Scratchpad: metal-feed-scan.mjs; als scripts/measure/measure-8-metals.ts übernehmen). Kalibriert staleness_max_s und beantwortet, ob die Equity-Feeds wirklich das komplette Blue-Ocean-Overnight-Fenster abdecken (bisher nur 2 Messpunkte: ~21:00 und ~00:40 UTC).
O3 (Abhängigkeit ohne Vertrag): Der Shard-1-Pusher ist ein unbekannter Dritter und kann jederzeit aufhören (23 Equity-Konten sind bereits eingeschlafen). Fallback-Kette ist definiert (Halted + Finnhub delayed, gelabelt), aber: wollen wir proaktiv identifizieren, wer pusht (On-Chain-Fee-Payer der Update-Txs analysieren), um das Risiko einschätzen zu können? Und deckt der Finnhub-Free-Tier Metalle ab (ungeprüft)?
O4 (Produkt, v1.1): Weekend-reduce-only für M1 gegen wrapper-abgeleiteten Preis mit Vest-artiger Weekend-Fee — v1 bewusst verworfen (adverse Selektion), aber als spätere Option dokumentieren oder ganz streichen?
O5 (Produkt/Recht): Gehören rechtlich bestrittene SPV-Wrapper (PreStocks-Vorfall, Übertragungen für nichtig erklärt) in den M3-Composite-Index (liquiditätsgewichtet, ehrlich „was der Markt zahlt") oder werden sie ausgeschlossen (Index-Reinheit)? Betrifft SPCX direkt.
O6 (Recht, nicht technisch): On-Chain-Publishing einer Referenzrate, gegen die unser eigenes Venue settelt, berührt aus DE/EU-Sicht potenziell Benchmark-Regulierung (BMR) — vor Mainnet juristisch klären; für Devnet/Hackathon unkritisch.
O7 (Koordination Perp-Kapitel): Konsumenten-Interface (Abschnitt 1.4), Keeper-Deleverage T−15, OI-Cap-Kalibrierung (Start: ≤20× 10k-Tiefe), Wind-down/Settlement-TWAP bei Ampel-Demote und Funding-Formeln müssen vom Perp-Kapitel gegengezeichnet werden — hier nur als verbindliche Schnittstelle spezifiziert.
O8 (Annahme): Einzelwert-Handels-Halts (LULD/News) erkennen wir nur über xStocks-isTradingHalted + Finnhub-Zeitstempel-Freeze — ob Pyth während eines Exchange-Halts weiterpublisht (und was dann), ist ungemessen; konservative Auslegung (Halted bei Widerspruch der Signale) ist gewählt, Restrisiko dokumentiert.
O9 (Betrieb): Watchdog auf zweiter, unabhängiger Infrastruktur (nicht Railway) wäre deutlich mehr wert als auf derselben — kleine Zusatzkosten, Entscheidung Armin.
O10 (Annahme Kosten): Tx-Kosten-Schätzung (~1,2–2 SOL/Monat) basiert auf unkontendierten Accounts und normalen Priority-Fee-Niveaus; bei Congestion-Spitzen ×10 möglich — Cap im Sender begrenzt das, dann landen Updates langsamer (ehrlich degradiert, nie falsch).
---

# Kapitel: Risiko-Design, Edge-Case-Matrix & v1-Parameter

Geltungsbereich: das Perp-Programm (Anchor v1, Peer-to-Pool, USDC-cash-settled) mit den drei Markttypen M1 (Index-Perps), M2 (Konvergenz-Märkte), M3 (Pre-IPO-Perps). Baut auf der bestehenden Maschine auf (Referenzraten-Publisher, Ampel mit Hysterese, Multiplikator inkl. Pending, 1k/10k/100k-Quotes) — nichts davon wird neu erfunden, das Programm konsumiert sie.

---

## 0. Risiko-Grundsätze (gelten überall, vor jeder Einzelregel)

1. **Fail-safe heißt: im Zweifel weniger Markt.** Jede Degradation geht in Richtung Reduce-Only/Freeze, nie in Richtung „weiterhandeln auf fragwürdigem Preis". Das ist die direkte Lehre aus SK Hynix ($57M Liquidationen durch EINEN anomalen Print) und Ostium ($18–24M via kompromittiertem Oracle-Key).
2. **Getrennte Töpfe.** Trader-Margin liegt in einem Escrow-Konto des Programms, NICHT im LP-Vault. Der Vault schuldet nur PnL-Auszahlungen und erhält Verluste. Konsequenz: „Vault-Unterdeckung" kann nie das Prinzipal der Trader treffen — nur unrealisierte Gewinne sind je haircut-fähig.
3. **Ein Index-Publisher-Account je Markt**, beschrieben durch `{price, publish_time, sequence, adjustment_factor, state}`. Das Programm prüft bei JEDER Instruktion: `sequence` streng monoton, `publish_time` nicht rückläufig, Alter gegen die Staleness-Schwelle des Markttyps, Preissprung gegen das Preisband. Publisher ist v1 der bestehende Worker (Hot Key) — ehrlich zentralisiert, siehe Matrix #20.
4. **Asymmetrische Autoritäten:** Der Publisher-/Keeper-Key darf eskalieren (pausieren, Reduce-Only setzen, Band-Clamp auslösen), aber NICHT deeskalieren. Unpause, Parameteränderung, Settlement-Auslösung und Programm-Upgrade nur über Squads-Multisig (2/3). Ein kompromittierter Hot Key kann den Markt damit nur anhalten, nicht öffnen oder umparametrieren.
5. **Adjustment-Faktor je M1-Markt** (Analogon zum Wrapper-Multiplikator, den wir längst beherrschen): `index = referenzrate × adjustment_factor`. Splits und ordentliche Dividenden gehen als Faktor hinein → der Index ist eine **Total-Return-Rate** und springt bei Corporate Actions nie. Faktor-Historie öffentlich per API (wie `shares_multiplier_history`) — „öffentlich herleitbar" bleibt gewahrt.
6. **Kein ADL, stattdessen Profit-Cap + Reserven.** Max. Auszahlung je Position = 300 % der Margin. Die Vault-Utilization rechnet mit dieser Worst-Case-Auszahlung: `Reserve je Position = 3 × Margin` (M2: 2 × Margin, weil das ±2.500-bp-Band den Gewinn ohnehin auf 200 % begrenzt), `U = Σ Reserven / TVL`. Damit ist die maximale Vault-Verbindlichkeit jederzeit exakt bekannt.
7. **Liquidation ist permissionless** (jeder darf, Bounty aus der Liquidation-Fee). Unser Keeper ist nur der schnellste Kandidat, kein Single Point of Failure.
8. **Lazy Accrual:** Borrow-Fees werden aus Zeitstempeln bei Berührung der Position berechnet (open/close/liquidate/settle) — kein Funding-Crank, der ausfallen kann. Klassisches Funding gibt es v1 nicht (Jupiter-JLP-Modell konsequent); Skew wird über OI-Seiten-Caps begrenzt.
9. **Rundung immer zugunsten des Vaults**, alle Beträge in USDC-6-Decimals, Preise als Fixed-Point mit Expo — kein f64 im Rechenpfad (CLAUDE.md-Konvention gilt auch on-chain).

### Markt-Zustandsmaschine

| Zustand | Open/Increase | Close/Reduce | Liquidation | LP Deposit | LP Withdraw-Claim |
|---|---|---|---|---|---|
| `OPEN` (M1: Börse offen; M2/M3: Normalbetrieb) | ✅ bis 5x (M1) / 2x | ✅ | ✅ | ✅ | ✅ |
| `CLOSED_EXCHANGE` (nur M1: Börse zu, Index eingefroren) | ✅ max 2x | ✅ | ✅ (nur Fee-Erosion, Index steht) | ✅ | ✅ |
| `REDUCE_ONLY` | ❌ | ✅ | ✅ | ✅ | ✅ |
| `PAUSED_CA` (Corporate-Action-Fenster) | ❌ | ❌ | ❌ | ✅ | ❌ |
| `FROZEN` (Index stale hart) | ❌ | ❌ | ❌ | ❌ (>1 h) | ❌ (>1 h) |
| `SETTLING` | ❌ | ❌ (nur Settlement-Crank) | ❌ | ✅ | ✅ nach Abschluss |
| `SETTLED` | — Claim-only — | | | | |

Wochenend-Modell M1 (Einordnung in die vier Modelle aus PERPS-RESEARCH §2): **Einfrieren wie gTrade, aber handelbar wie Ostium-light** — Index steht auf dem letzten (adjustierten) Close, Eröffnungen nur bis 2x, Gap-Risiko trägt der Trader sichtbar (UI-Banner), der Vault wird über Skew-Caps und den Montags-Gap-Modus (Matrix #3) geschützt. Kein Auto-Flat bestehender 5x-Positionen (Auslegung von „5x offen / 2x Börse-zu" = Eröffnungs-Cap; siehe Entscheidungen).

---

## (a) Edge-Case-Matrix

Testebenen: `[U]` = LiteSVM/Bankrun-Unit-Test im Programm, `[I]` = Integrationstest Worker↔Programm auf Devnet/Localnet, `[S]` = Offline-Simulation gegen aufgezeichnete Daten.

| # | Fall | Erkennung | Verhalten Programm | Verhalten Keeper/Worker | Verhalten UI | Test dafür |
|---|---|---|---|---|---|---|
| 1 | **Index stale (weich) bei offener Position** | `now − publish_time` > No-Open-Schwelle (M1 offen: 60 s; M2: 3 min; M3: 5 min) ODER Pyth-Confidence > 50 bp | Opens/Increases abgelehnt (`StaleIndex`); Close/Reduce/Liquidation weiter erlaubt (Preis noch brauchbar alt) | Worker alarmiert sich selbst (Sentry/Pager); Quellen-Failover Pyth→Finnhub prüfen | Gelbes Banner „Index N s alt — nur Schließen", Alters-Badge rot | [U] publish, warp +90 s, open ⇒ `StaleIndex`; close ⇒ ok |
| 2 | **Orakel-Publisher tot** (unser Worker down) | `now − publish_time` > Freeze-Schwelle (M1 offen: 5 min; M1 zu: Heartbeat > 30 min; M2: 10 min; M3: 30 min) | Markt de facto `FROZEN`: KEINE Aktion mehr, auch kein Close (Schutz vor Cherry-Picking auf altem Preis), keine Liquidationen; nach 1 h zusätzlich LP-Deposit/Claim gesperrt (NAV unzuverlässig); nach 72 h darf Multisig Notfall-Settlement zum letzten gültigen Index einleiten | Railway-Restart-Policy + externer Watchdog (Uptime-Ping auf Publish-Takt); zweiter Standby-Publisher-Key ist v2 | Rotes Vollbanner „Markt eingefroren, Publisher offline seit …", Countdown zu 72 h-Regel | [U] warp +6 min ⇒ alles `MarketFrozen`; [I] Chaos-Test: Worker-Prozess killen, Alarm < 2 min |
| 3 | **Preis-Gap über Liquidationsschwelle hinaus (Bad Debt)** — Montag/Earnings | Publisher will Sprung > Band-Clamp publizieren | Gap-Staging: Programm akzeptiert max. 7,5 % je Update (M1), min. 30 s Abstand → 30 %-Gap wird in ~4 Stufen über ≥ 2 min eingepreist; Liquidationen laufen auf jeder Stufe; ist Equity < 0: Position schließt zu 0, Fehlbetrag wird als Bad-Debt-Event gebucht und aus Insurance, dann Vault-NAV gedeckt (Wasserfall #4); während Staging keine Opens | Worker erkennt Gap (erster frischer Print weicht > Band ab), publisht die Treppe automatisch; Keeper priorisiert Liquidationen nach Unterdeckungsrisiko | Banner „Gap-Modus: Index wird gestuft nachgeführt"; Bad-Debt-Events öffentlich auf einer Stats-Seite | [U] Staging-Sequenz −30 %, Position 5x: assert Bad Debt = erwarteter Fehlbetrag, Insurance debitiert; [S] SK-Hynix-Szenario nachspielen: einzelner −28 %-Print → Clamp greift, kein Full-Gap in einem Update |
| 4 | **Vault-Unterdeckung & Wasserfall** | Bad Debt > Insurance-Bestand; Extremfall: Σ positive Trader-Equity > Vault-TVL | Wasserfall fest verdrahtet: (1) Insurance-Fund; (2) Vault-NAV (LP-Haircut implizit über Share-Preis — das IST Peer-to-Pool); (3) Extremfall: Multisig löst Global-Settlement aus, alle Märkte `SETTLING` zum letzten gültigen Index, Auszahlung: Margin-Escrow zu 100 % zurück, unrealisierte Gewinne pro-rata aus Restvault. **Kein ADL** (Begründung: Profit-Cap + Reserven-Utilization machen die Max-Verbindlichkeit jederzeit bekannt; ADL-Komplexität und -Vertrauensschaden lohnen im 5-Wochen-Fenster nicht; Jupiter/GMX/Gains kommen ebenfalls ohne aus) | Keeper published Insurance-/NAV-Stand; bei Insurance < 1 % TVL setzt Worker automatisch halbierte OI-Caps (Vorsichtsmodus) | Vault-Seite zeigt Insurance-Füllstand, Utilization, Bad-Debt-Historie offen | [I] Skript-Szenario: Gewinnposition > Insurance ⇒ NAV sinkt korrekt; Global-Settlement-Drill auf Devnet: pro-rata-Rechnung nachprüfbar |
| 5 | **Aktiensplit bei offener M1-Position** | Vorab: Finnhub-Corporate-Action-Kalender + xStocks-Kalender + **Pending-Multiplikator des zugehörigen Wrappers (unsere Maschine sieht den Split on-chain, bevor er wirkt)**. Befund der Recherche: Pyth dokumentiert KEINE Split-Bereinigung — der Feed folgt schlicht den (am Ex-Tag neu basierten) Börsenprints, d. h. er gappt um den Split-Faktor | Markt geht T−1 16:00 ET in `PAUSED_CA`; Multisig-gated `set_adjustment_factor(ratio)`; Index bleibt per Konstruktion stetig (`index = ref × factor`), KEINE Positions-Mutation nötig (kein O(n)-Crank); Re-Open erst nach Verifikation | Worker verifiziert nach Börseneröffnung: erster frischer Print × neuer Faktor ≈ letzter Index (±50 bp), dann Unpause-Request an Multisig | Hinweis am Markt ab Ankündigung; Faktor-Historie verlinkt | [U] NFLX-10:1-Fixture: Faktor anwenden, assert Index-Sprung < 10 bp; Position-PnL über das Ereignis = 0 |
| 6 | **Split/Multiplikator-Sprung bei offenem M2-Markt** | `pending_multiplier` + `effectiveTs` aus dem Mint (Messung 1 beweist: wird vorab gesetzt) | **Ja, Pending-Fenster = Handelspause.** Kritisch: zwischen `effectiveTs` (z. B. 00:30 UTC) und dem Re-Basing des Börsenkurses (Eröffnung) ist `fair = ref_alt × mult_neu` um den Split-Faktor falsch → der Konvergenz-Index würde einen Fake-Sprung von tausenden bp zeigen. Deshalb: `PAUSED_CA` von `effectiveTs − 6 h` bis (erster frischer Post-Split-Print UND |D| < 500 bp stabil über 15 min); keine Liquidationen im Fenster, Index eingefroren | Worker kennt `effectiveTs` aus dem Multiplikator-Job und setzt die Pause selbsttätig (Eskalation erlaubt), meldet Re-Open-Bedingung erfüllt → Multisig-Unpause | „Corporate-Action-Fenster, Handel pausiert bis …" mit Erklärung | [I] AAPLx-Pending aus Messung 1 als Fixture nachspielen: assert Pause aktiv, kein Trade im Fenster möglich, kein Fake-D publiziert |
| 7 | **Dividenden** | Finnhub-Dividendenkalender (Ex-Datum, Betrag); ex post Cross-Check über Multiplikator-Drift der Wrapper | **Positionierung: M1-Index ist Total-Return** — ordentliche Dividende geht am Ex-Tag als `factor ×= (1 + div/close)` ein, Index stetig, kein deterministischer Short-Gewinn gegen den Vault (bei Oracle-Ausführung ohne eigene Preisfindung wäre ein PR-Index eine planbare Arbitrage). CF-Benchmarks-TR ist die Blaupause; die Wrapper selbst sind via Multiplikator ebenfalls quasi-TR — M1 und M2 werden damit konsistent. Kein `PAUSED_CA` nötig (Faktor-Update atomar mit erstem Ex-Tag-Publish) | Worker wendet Faktor mit dem ersten Publish des Ex-Tages an; Sanity: |Faktor-Sprung| < 5 % sonst Eskalation | Chart zeigt Index (TR) UND echten Börsenkurs als zweite Linie; Tooltip erklärt Differenz | [U] Ex-Tag-Fixture: Short über Ex-Datum ⇒ PnL ≈ 0; Faktor-Historie-API konsistent |
| 8 | **Trading-Halt der Aktie (LULD/News)** | Pyth publisht nicht mehr/Confidence explodiert, während Börsenzeit; Finnhub-Preis steht; Erkennung unscharf — ehrlich: wir erkennen „Preis altert zur Handelszeit", nicht den Halt-Grund | Greift automatisch über #1/#2: > 60 s kein Open, > 5 min `FROZEN`. Resume läuft über den Gap-Modus (#3), weil Halts oft mit Sprüngen enden | Worker annotiert das Event (Halt-Verdacht) fürs Log/UI | Banner „Handelsaussetzung im Underlying vermutet" | [I] Feed 20 min einfrieren zur Handelszeit ⇒ Zustandsfolge OPEN→no-open→FROZEN→Gap-Staging |
| 9 | **Earnings-Fenster** (Gap-Prävention, Einzelaktien) | Finnhub-Earnings-Kalender | Publisher darf je Markt ein temporäres `max_leverage`-Override setzen (nur senken!): T−1 15:00 ET bis T+1 10:00 ET max 3x Eröffnung; Bestandspositionen unangetastet (gTrade-Vorbild: Eröffnungssperren vor Earnings/Dividenden) | Worker setzt/löst das Override aus dem Kalender | Countdown „Earnings — Eröffnung max 3x" | [U] Override aktiv ⇒ 5x-Open rejected, 3x ok, ETF (SPY) unberührt |
| 10 | **Wrapper fällt von liquid auf illiquid/dead bei offenem M2-Markt** | Bestehende Ampel mit Hysterese (8 Läufe bergab ≈ 24 h) — Statuswechsel-Event des Workers | Bei Downgrade: sofort `REDUCE_ONLY` + **Zwangs-Settlement-Countdown 7 Kalendertage**. Settlement-Preis = **24 h-TWAP des Index aus dem letzten gültigen (liquid-)Zeitraum vor dem Downgrade** — nie der letzte Print (Manipulations-/Todeszuckungs-Schutz). Re-Upgrade auf liquid innerhalb der 7 Tage bricht den Countdown ab. Nach Ablauf: `SETTLING`, Keeper-Crank schließt alle Positionen cash zum TWAP, Close-Fee entfällt | Worker liefert Downgrade-Event + eingefrorenen TWAP; Keeper crankt Settlement permissionless | Roter Countdown auf der Marktseite, Push/Mail an offene Positionen | [I] Ampel künstlich degradieren ⇒ Reduce-Only sofort; warp 7 d ⇒ Settlement exakt zum vorberechneten TWAP |
| 11 | **Wrapper-Emittent Halt/Depeg** (Backed setzt Redemption aus, struktureller Depeg) | `isTradingHalted` aus xStocks-API; |D| > 2.000 bp anhaltend > 24 h | `REDUCE_ONLY`; bleibt |D| > 2.000 bp über 24 h → wie #10 Settlement-Pfad (strukturelles Event ist kein Trading-Gegenstand mehr) | Worker pollt das Flag ohnehin; Eskalation an Multisig | Warnhinweis mit Emittenten-Status | [I] Flag mocken ⇒ Reduce-Only; D-Serie > Band ⇒ Countdown startet |
| 12 | **M2-Index-Manipulation über den Wrapper-Pool** (JELLYJELLY/POPCAT-Vektor auf uns gemünzt) | Konstruktiv erschwert, nicht nur erkannt | Index-Konstruktion dämpft: D aus **Mid der impact-gewichteten 10k-Buy- UND -Sell-Quotes** (Manipulator muss beide Seiten mit echtem Inventar bewegen), **EWMA τ = 10 min**, Clamp 250 bp/Update, Hard-Band ±2.500 bp. Ökonomie: Max-Gewinn je Angreifer-Position = Cap 1.000 USDC × 2x × Band — die Kosten, einen sechsstelligen Pool über ein 10-min-EWMA-Fenster verschoben zu halten (Spread, Fees, Inventarrisiko), übersteigen das um Größenordnungen; OI-Cap 2 % TVL deckelt den Gesamtschaden | Worker loggt Quote-Ausreißer (einzelner Quote-Sprung > 500 bp) als Manipulationsverdacht; Publisher darf Markt eskalierend pausieren | — (bewusst keine Angreifer-Doku im UI) | [S] Aufgezeichnete Quote-Streams + injizierte einseitige Pushes: assert Index-Bewegung < 20 % des Push-Betrags; Angriffs-P&L-Rechnung als Notebook im Repo |
| 13 | **Delisting/Merger des Underlyings (M1)** | Öffentliche Ankündigung (manuell/Finnhub) | Multisig setzt `REDUCE_ONLY` ab Bekanntgabe (≥ 5 Handelstage vor Wirksamkeit) + Settlement zum letzten regulären (adjustierten) Schlusskurs bzw. Cash-Merger-Gegenwert | Worker liefert finalen Settlement-Preis, Keeper crankt | Ankündigung + Countdown | [U] Announce→ReduceOnly→warp→Settle-Pfad |
| 14 | **M3: IPO des Pre-IPO-Unternehmens / Komponenten-Ausfall des Composite** | IPO: öffentlich; Komponente: Ampel-Downgrade eines Composite-Wrappers | IPO = Erfolgs-Settlement: `REDUCE_ONLY` ab Pricing-Ankündigung, Settlement zum 24 h-Composite-TWAP vor dem Cutoff; danach ggf. neuer M1-Markt (kein automatischer Positions-Übertrag — bewusst einfach). Komponenten-Ausfall: Composite reweighted liquiditätsgewichtet auf die Rest-Komponenten; fällt die letzte legitime Komponente → wie #10 (7-Tage-Settlement) | Worker rebalanciert Gewichte und publisht Komponenten-Liste (öffentlich herleitbar!) | Composite-Zusammensetzung permanent sichtbar auf der Marktseite | [U] Komponente droppen ⇒ Gewichts-Summe = 1, Index-Sprung < Clamp; [I] IPO-Drill |
| 15 | **LP-Withdraw-Run während großem Trader-Gewinn** | Withdraw-Requests > liquide Kapazität | **Request→Claim mit 24 h Delay** (kein Front-Running von News/Gaps); Claim nur wenn (a) Post-Withdraw-Utilization ≤ 85 % und (b) kein Markt > 1 h `FROZEN` (NAV sonst unzuverlässig). First-come-first-served, kein Pro-rata in v1. NAV zum Claim-Zeitpunkt (nicht Request) — Verluste zwischen Request und Claim trägt der LP mit | Keeper überwacht Queue-Stau als Metrik; Stau > 50 % TVL = Alarm | Vault-Seite: Queue-Länge, eigene Wartezeit, Utilization live | [U] 10 Requests + Trader-Gewinn ⇒ Claims blocken bei U > 85 %, Reihenfolge korrekt; NAV-Zeitpunkt-Test |
| 16 | **Liquidations-Race / partielle Liquidation** | Zwei Keeper senden im selben Slot | **Volle Liquidation, keine partielle in v1** (Max-Positionsgrößen sind klein relativ zum Vault; weniger Pfade = weniger Bugs im Zeitfenster). Instruktion ist idempotent geschützt: prüft `position.state == Open` und Health erneut — der Zweite bekommt sauber `AlreadyLiquidated`/`Healthy`, kein Doppel-Payout möglich (Solana-Account-Locking serialisiert ohnehin) | Eigener Keeper priorisiert nach Unterdeckung; Bounty macht Dritte zu Backup | Liquidationen im Positions-Log des Traders | [U] Bankrun: zwei Liq-Txs auf dieselbe Position ⇒ genau ein Payout; Health-Grenzfall exakt auf MM |
| 17 | **Keeper offline** | Watchdog (Heartbeat-Metrik) | Kein Programm-Schaden: Liquidationen permissionless (Bounty lockt Dritte), Borrow lazy (kein Crank nötig), Settlement-Cranks permissionless sobald `SETTLING`. Einziger echter Ausfallpunkt ist der Index-Publisher → das ist Fall #2 | Railway-Restart + Alarm; Runbook: Keeper-Key-Rotation | — | [I] Keeper stoppen, Dritt-Wallet liquidiert erfolgreich und erhält Bounty |
| 18 | **Rundungs-Staub / Dust-Positionen** | — (konstruktiv) | Alle Rundungen floor zugunsten Vault; Restposition < 10 USDC Notional nach Reduce ⇒ Zwangs-Vollschließung im selben Ix; Vault-Share-Mint floor, Redeem floor; Staub akkumuliert im Vault | — | Beträge auf 2 Nachkommastellen, Staub unsichtbar | [U] Property-/Fuzz-Test: 10⁶ zufällige Trades ⇒ Invariante `vault_balance ≥ Σ Ansprüche` hält immer |
| 19 | **Positions-Spam / Griefing** | — (konstruktiv) | Min-Margin 10 USDC + Open-Fee-Floor 0,10 USDC + Account-Rent zahlt der Nutzer + genau EINE Position je Wallet×Markt×Richtung (Increase merged) ⇒ Spam kostet linear Geld, Keeper-Last bleibt O(offene Positionen) und jede Liquidation trägt ihre Bounty selbst (≥ 1 USDC aus der Margin) | Keeper-Iterationslast als Metrik | — | [U] Open < 10 USDC ⇒ rejected; zweites Open gleicher Richtung merged |
| 20 | **Oracle-Sequenz-Replay / Publisher-Key-Kompromittierung** | Programm-Checks + Anomalie-Monitoring | v1-Publishing sind normale signierte Ixs (kein off-chain-signiertes Payload) ⇒ klassisches Replay scheitert schon an der Runtime; der `sequence`/`publish_time`-Monotonie-Check schützt zusätzlich gegen umsortiert landende konkurrierende Publishes (alter Preis kann neuen nie überschreiben). Key-Kompromittierung (Ostium-Lektion): Schaden ist begrenzt auf Band-Clamp × Frequenz innerhalb der OI-Caps, Angreifer kann nicht umparametrieren (Autoritätentrennung #0.4); Multisig kann Publisher-Key rotieren | Off-Chain-Anomalie-Wächter: publizierter Index vs. unabhängige Zweitquelle (Finnhub) > 3 % Differenz ⇒ Auto-Pause durch Zweitprozess | Statusseite: letzter Publish, Quelle | [U] Publish mit seq n, dann n−1 ⇒ rejected; publish_time-Regress ⇒ rejected; [S] „böser Publisher" maximiert Schaden ⇒ obere Schranke = Bänder×Caps nachgerechnet |
| 21 | **Programm-Upgrade mit offenen Positionen** | — (Prozess) | Upgrade-Authority = Squads 2/3. Verfahren: Ankündigung → global `REDUCE_ONLY` → Upgrade (verifiable build) → Smoke-Checks → Unpause. Account-Structs tragen ab v1 Reserved-Padding (64 Bytes) ⇒ Erweiterungen ohne Migration; Migrations-Ixs nur additiv | Worker pausiert Publishing während des Fensters nicht (Index läuft weiter — Freeze wäre unnötige Kopplung) | Wartungsbanner mit Zeitfenster | [U] LiteSVM: Alt-State-Fixture + neues Binary ⇒ Deserialisierung + ein voller Trade-Zyklus grün |
| 22 | **USDC-Depeg** | — | Bewusst KEIN USDC-Preis-Oracle in v1: Collateral, PnL und Settlement sind einheitlich in USDC denominiert — ein Depeg trifft alle Seiten symmetrisch; das verbleibende reale Verlustrisiko der Nutzer wird dokumentiert, nicht wegmodelliert | — | Risikohinweis in Docs/ToS | — (dokumentiertes Restrisiko, kein Test) |
| 23 | **Upstream-Quelle stirbt: Pyth-Hot-Core-Feed schläft ein** (die 16 Live-Feeds crankt ein Dritter — wir können ohne Pyth Pro nicht selbst cranken!) | Worker-Vergleich: Finnhub bewegt sich, On-Chain-Pyth altert > 10 min zur Handelszeit | Markt `REDUCE_ONLY` im „Delayed-Modus": Index läuft auf Finnhub-15-min-delayed weiter, aber NUR für Closes — delayed ist nicht liquidations-tauglich, Liquidationen pausieren (ehrlich: Vault trägt derweil erhöhtes Risiko, deshalb Reduce-Only). Kein neuer Live-Push binnen 5 Handelstagen ⇒ Settlement zum Finnhub-Tagesschluss mit 24 h Ankündigung | Worker degradiert Quelle laut (bestehende Hermes→On-Chain-Failover-Mechanik erweitert um On-Chain→Finnhub) | Badge „Referenz verzögert (15 min) — nur Schließen" | [I] Pyth-Konto-Fixture altern lassen, Finnhub-Mock läuft weiter ⇒ Delayed-Modus aktiv, Open rejected, Close zum Delayed-Preis ok |

---

## (b) Parametertabelle v1

Phasen: **Devnet** (Hackathon, bis 02.11.) = identische Parameter mit Test-USDC; **Mainnet-Beta** = %-Caps UND absolute USDC-Decken (unten in Klammern); Decken fallen erst nach 3 Monaten unfallfreiem Betrieb + Insurance ≥ Ziel.

### Hebel & Margin

| Parameter | M1 (Börse offen) | M1 (Börse zu) | M2 | M3 | Begründung (1 Zeile) |
|---|---|---|---|---|---|
| Max. Hebel (Eröffnung) | 5x | 2x | 2x | 2x | Produktvorgabe; M3 startet am unteren Rand von „2–3x", Composite-Unsicherheit zuerst beweisen |
| Initial Margin | 20 % | 50 % | 50 % | 50 % | Kehrwert des Hebels — keine separate Stellschraube, ein Freiheitsgrad weniger |
| Maintenance Margin | 5 % | 5 % | 10 % | 10 % | M1: ~15 %-Puffer bis Wipeout bei 5x deckt normale Overnight-Gaps; M2/M3: träge Indizes + Settlement-Pfade rechtfertigen frühe Liquidation |
| Earnings-Override (nur M1-Einzelaktien) | max 3x (T−1 15:00 ET → T+1 10:00 ET) | — | — | — | Earnings-Gaps ±10–15 % sind der wahrscheinlichste Bad-Debt-Pfad; gTrade-Vorbild (Eröffnungssperren vor Earnings) |
| Profit-Cap | +300 % der Margin | ← | ← (Band begrenzt de facto auf +200 %) | ← | Macht die maximale Vault-Verbindlichkeit je Position exakt berechenbar — der ADL-Ersatz (Gains cappt bei 900 %, wir konservativer) |
| Reserve je Position (Utilization-Basis) | 3 × Margin | 3 × Margin | 2 × Margin | 3 × Margin | = maximale Auszahlung unter Profit-Cap; Utilization misst damit echte Worst-Case-Liability statt Notional-Proxy |

### Fees

| Parameter | Wert | Begründung |
|---|---|---|
| Open/Close M1 | 8 bp / 8 bp | Zwischen Jupiter-Perps (6 bp) und gTrade-Equities; deckt Oracle-Kosten+Insurance, bleibt unter CEX-Aktien-CFDs |
| Open/Close M2 | 5 bp / 5 bp | Zielbewegungen sind 50–150 bp — 10 bp Roundtrip lässt den Trade leben, ohne Manipulations-Spielgeld zu sein |
| Open/Close M3 | 20 bp / 20 bp | Composite-Unsicherheit + dünnste Datenlage = teuerster Markt; dämpft zugleich Zock-Flow |
| Open-Fee-Floor | 0,10 USDC | Spam-Preisuntergrenze (Matrix #19) |
| Borrow-Fee (je Seite, auf Notional, stündlich, lazy) | `r(U) = 0,0010 % + 0,0040 %·min(U;0,8)/0,8 + 0,0150 %·max(0;U−0,8)/0,2` | Jupiter-Modell (Utilization-basiert statt Funding); Kink bei 80 % macht Vault-Vollauslastung unattraktiv (100 % ⇒ 0,02 %/h ≈ 175 %/a) |
| Kein klassisches Funding | — | Oracle-Ausführung ohne eigene Preisfindung braucht keine Mark-Index-Konvergenz; Skew regeln Caps (v2-Option: skew-abhängige Open-Fee) |
| Liquidation-Fee | 1,0 % des Notionals; Split 30 % Keeper (Floor 1 USDC) / 70 % Insurance | Bei MM 5 % bleibt dem Trader ~80 % der Rest-Equity; Floor hält Dust-Liquidationen wirtschaftlich; Insurance-Lastigkeit weil der Fund die Gaps bezahlt |
| LP-Withdraw-Fee | 0,1 % (an den Vault) | Anti-Yield-Sniping analog JLP-Mint/Burn-Fee |
| Fee-Verteilung (Open/Close/Borrow) | 50 % LP-Vault / 30 % Insurance (nach Zielerreichung → LP) / 20 % Treasury | LP-APY ist das Produkt der Gegenseite; Insurance muss aus dem Flow wachsen; Treasury finanziert Oracle-Betrieb |

### Caps & Größen (je Markt; % vom Vault-TVL, Beta-Decken absolut)

| Parameter | M1 | M2 | M3 | Begründung |
|---|---|---|---|---|
| OI-Cap je Markt | 15 % (Beta: 15k USDC) | 2 % (Beta: 10k) | 5 % (Beta: 10k) | M1 trägt das Volumen; M2 klein wegen Manipulations-Ökonomie (#12); M3 mittel wegen breiter Bänder |
| Netto-Skew-Cap je Markt | 7,5 % | 1 % | 2,5 % | Wochenend-/Event-Einseitigkeit ist der eigentliche Vault-Killer — halbe OI-Cap als harte Richtungsgrenze |
| Global: Σ Reserven / TVL | ≤ 70 % | ← | ← | 30 %-Puffer für Withdraws + gleichzeitige Gaps mehrerer Märkte |
| Max. Positionsgröße | 2 % TVL (Beta: 2.500) | 0,5 % TVL (Beta: 1.000) | 1 % TVL (Beta: 1.500) | Einzelposition darf weder Vault noch (M2) den Wrapper-Pool bewegen können |
| Min. Margin | 10 USDC | ← | ← | Spam-Schwelle, deckt Keeper-Bounty-Floor |
| Positionen je Wallet×Markt×Richtung | 1 (Increase merged) | ← | ← | O(Positionen) für Keeper klein halten; Hedge (long+short) bleibt möglich |

### Preisbänder & Staleness

| Parameter | M1 | M2 | M3 | Begründung |
|---|---|---|---|---|
| Publish-Takt (Soll) | 10 s (offen) / Heartbeat 5 min (zu) | 30 s | 60 s | On-Chain-Pyth liefert ~Slot-Takt; M2/M3 hängen an Quote-Kadenz der bestehenden Maschine |
| Band-Clamp je Update | 7,5 %, Folge-Update ≥ 30 s (Gap-Staging) | 250 bp | 10 % | Ein anomaler Print kann nie voll durchschlagen (SK-Hynix-Lektion); echte Gaps preisen in ~2 min treppauf ein |
| Absolutes Band | — | ±2.500 bp (24 h drüber ⇒ Settlement-Review) | Tagesmove > 25 % ⇒ Reduce-Only + Review | M2: jenseits ±25 % ist es ein strukturelles Emittenten-Event; M3: „breite Bänder" laut Produktvorgabe, aber mit Notbremse |
| Glättung | — (Pyth ist institutionell) | EWMA τ = 10 min auf D | EWMA τ = 30 min auf Composite | Dämpft Pool-Pushes; Konvergenz/Pre-IPO bewegen sich in Stunden, nicht Sekunden |
| Staleness: kein Open ab | 60 s (offen) | 3 min | 5 min | ~6 verpasste Updates = Quelle wackelt |
| Staleness: Freeze ab | 5 min (offen) / Heartbeat > 30 min (zu) | 10 min | 30 min | Ab hier ist auch Schließen Cherry-Picking auf totem Preis |
| Pyth-Confidence-Grenze | conf/price > 50 bp ⇒ wie stale | — | — | plan.md-`max_conf_ratio_bps`-Mechanik wiederverwendet; weite Confidence = Halt-/Chaos-Indikator |

### M2-Spezifika (Zusammenfassung der Konstruktion)

| Parameter | Wert | Begründung |
|---|---|---|
| Index-Definition | `D_bp = 10⁴ × (P_mid,impact(10k) − fair) / fair`, `fair = ref × mult`, P aus Mid der impact-gewichteten Buy-/Sell-10k-Quotes | Beide Quote-Seiten nötig ⇒ Manipulator braucht echtes Inventar in beide Richtungen; „Index impact-gewichtet statt Mid" ist Produktvorgabe |
| Zulassung | Nur Ampel-`liquid` (43 Kandidaten) UND Underlying im Live-Fair-Value-Set | Ohne live Fair Value ist D am Wochenende die einzige Bewegungsquelle — gewollt (Wochenend-Premium ist handelbar), aber nur auf liquiden Wrappern vertretbar |
| Zwangs-Settlement bei Ampel-Verlust | Reduce-Only sofort, Settlement nach 7 Tagen zum 24 h-TWAP vor Downgrade; Re-Upgrade bricht ab | Matrix #10; 7 Tage > Ampel-Hysterese (24 h) gibt echten Erholungen Raum, TWAP entzieht dem letzten Zuckungs-Print die Settlement-Macht |

### Vault/LP & Insurance

| Parameter | Wert | Begründung |
|---|---|---|
| Withdraw Request→Claim | 24 h | Kein Front-Running von Wochenend-Gaps/News durch LPs; kürzer als Gains-Epochen, weil unsere Caps kleiner sind |
| Claim-Gate | Post-Utilization ≤ 85 % UND kein Markt > 1 h `FROZEN` | Vault kann nie unter offene Worst-Case-Liability leerlaufen; kein LP-Exit auf unzuverlässigem NAV |
| Insurance-Ziel | 5 % TVL | Deckt ~6 gleichzeitige „10 %-über-Wipeout"-Gaps auf voll ausgeschöpftem Skew eines Marktes (Rechnung im Text unten) |
| Vorsichtsmodus | Insurance < 1 % TVL ⇒ OI-Caps halbiert | Frisch gestarteter oder gerade geleerter Fund = dünnste Phase, also kleinste Segel |

---

## (c) Bad-Debt- & Insurance-Design

**Eigener Insurance-Anteil: JA** — als separates On-Chain-USDC-Konto (`insurance_fund`), öffentlich einsehbar, gespeist aus 30 % aller Trading-/Borrow-Fees + 70 % der Liquidation-Fees. **Zielgröße 5 % des Vault-TVL**; oberhalb des Ziels fließt der 30 %-Anteil an die LPs (APY-Kicker). Kein Treasury-Seed nötig für Devnet; für den Mainnet-Beta-Start empfohlener Seed: 1.000–2.500 USDC aus dem Treasury, damit der Vorsichtsmodus nicht monatelang die Caps halbiert.

Begründung der Größenordnung: Worst-Case-Pfad ist ein Montags-/Earnings-Gap auf ausgeschöpftem Skew. Beispiel Vault 100k: Skew-Cap M1 = 7,5k einseitig; ein Gap 10 Punkte über der Wipeout-Schwelle (also ~25 % bei 5x-Mix) erzeugt Bad Debt ≈ 10 % × 7,5k = 750 USDC. Insurance-Ziel 5k deckt ~6 solcher Ereignisse, bevor der Vault-NAV überhaupt berührt wird — und Earnings-Override + Wochenend-2x machen den 25 %-Gap auf ausgeschöpftem Skew bereits unwahrscheinlich.

**Wasserfall bei Unterdeckung (fest verdrahtet, keine Ermessensentscheidung im Ernstfall):**

1. **Position-Level:** Liquidation verwertet die Margin der Position vollständig; Fehlbetrag = Bad-Debt-Event (on-chain geloggt).
2. **Insurance-Fund** zahlt den Fehlbetrag an den Vault.
3. **Vault-NAV** trägt den Rest — der LP-Haircut geschieht implizit über den Share-Preis. Das ist kein Sonderfall, sondern die ehrliche Natur von Peer-to-Pool; er wird nur nie das *Prinzipal der Trader* treffen, weil Margin-Escrow und Vault getrennt sind (Grundsatz #0.2).
4. **Extremfall** (Σ offener positiver Trader-Equity > Vault-TVL, z. B. nach Publisher-Katastrophe): Multisig-Global-Settlement — alle Märkte `SETTLING` zum letzten gültigen Index; Auszahlungsreihenfolge: Margin-Rückzahlung 100 % → unrealisierte Gewinne pro-rata aus dem Restvault. Haircut trifft ausschließlich unrealisierte Gewinne.

**ADL: NEIN.** Begründung: (1) Profit-Cap + Reserven-Utilization machen die maximale Vault-Verbindlichkeit jederzeit exakt bekannt — das Solvenzproblem, das ADL löst, wird bei uns konstruktiv verhindert statt kurativ; (2) die Peer-to-Pool-Vorbilder (Jupiter, GMX, Gains) betreiben ebenfalls kein ADL; (3) ADL-Logik (Ranking, Teilschließungen profitabler Gegenpositionen) ist im 5-Wochen-Fenster ein unverantwortlicher Komplexitäts- und Vertrauenskosten-Posten.

---

## (d) Regulatorik — pragmatisch

1. **Devnet-Phase als Schutzschild:** Bis Hackathon-Ende (02.11.2026) läuft ausschließlich Devnet mit Test-USDC — kein Kundengeld, keine Derivate-Dienstleistung, Colosseum-Judging braucht nicht mehr. Das ist zugleich das ehrliche Argument im Pitch: „Risiko-Design zuerst, echtes Geld später."
2. **Geo-Block (Mainnet):** Frontend-IP-Blocking (Cloudflare/Vercel-Geo-Header) nach dem Pacifica-Vorbild: **USA, Kuba, Iran, Afghanistan, Syrien, Nordkorea, Krim/Sewastopol** (+ Donezk/Luhansk und die jeweils aktuelle OFAC-Comprehensive-Liste). ToS mit ausdrücklichem VPN-/Umgehungsverbot und Selbst-Zusicherung des Nutzers — exakt die Konstruktion, die Pacifica, Ostium (non-US) und Kraken (Bermuda, non-US) fahren.
3. **Wallet-Screening:** v1 nur Frontend: Abgleich der Connect-Wallet gegen die statische OFAC-SDN-Adressliste (kostenlos, täglicher Sync). TRM/Chainalysis-API ist v2 (kostenpflichtig). **Ehrlich dokumentieren:** Das Programm selbst ist permissionless; der Block sitzt im Interface — wie bei allen Vorbildern. Interface-/Protokoll-Trennung sauber ziehen (Open-Source-Programm ≠ Dienstleistungsangebot des Frontend-Betreibers).
4. **Disclaimer-Set (Marktseite + ToS):** synthetisches, cash-settled Produkt; kein Anspruch auf die Aktie, keine Aktionärsrechte; Dividenden werden rechnerisch im TR-Index reinvestiert, nicht ausgeschüttet; Index-Methodik + Faktor-Historie öffentlich; Liquidations- und Totalverlustrisiko; USDC-Depeg-Risiko; Publisher-Zentralisierung in v1 benannt.
5. **Deutschland/EU — die unbequeme offene Frage:** Perps auf Aktien sind MiFID-II-Derivate; ein Betrieb *aus Deutschland heraus* für ein öffentliches Mainnet ist ohne Erlaubnis heikel — MiCA hilft hier nicht, weil Wertpapier-Derivate ausgenommen sind. Alle Vorbilder lösen das über Offshore-Betreibergesellschaften (Kraken: Bermuda; Ostium/Pacifica: non-US-Konstrukte). **Vor einem öffentlichen Mainnet-Launch: Rechtsberatung zu Betreiberkonstrukt und ggf. DE/EU-Frontend-Block.** Für Hackathon (Devnet) und einen eng gecappten Friends-&-Family-Beta-Betrieb ist das Risiko klein, aber es ist eine Armin-Entscheidung, kein Design-Detail.

---

## (e) Start-Märkte: 15 konkret

Harte Zulassungsregel: M1 nur Underlyings aus dem **Live-16er-Set** (On-Chain-Pyth, Messung 6) — Finnhub-delayed ist Backstop, nie Primärindex. M2 nur Ampel-`liquid`-Wrapper, deren Underlying ebenfalls im Live-Set ist (Fair Value muss live sein). M3 nur Komponenten mit unbestrittener Rechtsbasis.

| # | Markt | Typ | Index-Quelle | Begründung |
|---|---|---|---|---|
| 1 | TSLA | M1 | Pyth live × Faktor | Meistgelisteter Equity-Perp überhaupt (Pacifica, GMX, Kraken, XYZ) — Nachfrage bewiesen |
| 2 | NVDA | M1 | ← | dito; Halbleiter tragen laut CoinMarketCap-Daten das RWA-Perp-Wachstum |
| 3 | SPY | M1 | ← | Der Index-Basiswert; ETF ohne Earnings-Gaps = risikoärmster Markt des Sets |
| 4 | QQQ | M1 | ← | Tech-Beta-Nachfrage, gleiche risikoarme ETF-Klasse |
| 5 | AAPL | M1 | ← | Pflicht-Ticker jeder Equity-Venue; tiefster, gap-ärmster Einzeltitel |
| 6 | MSTR | M1 | ← | Krypto-affinster Aktien-Ticker (auf jeder Vorbild-Venue gelistet); hohe Vol = Fee-Flow, mit Earnings-Override beherrscht |
| 7 | SNDK | M1 | ← | ~$2,9 Mrd./Woche Perp-Volumen anderswo — heißester Semi-Titel, und wir haben den Live-Feed |
| 8 | MU | M1 | ← | Zweiter belegter Semi-Nachfrage-Titel aus dem RWA-Perp-Boom; im Live-16er-Set |
| 9 | NVDAx | M2 | D(NVDAx vs. Pyth×Mult) | Liquidester Wrapper eines Live-Underlyings — Schaufenster-Konvergenzmarkt |
| 10 | TSLAx | M2 | ← analog | Zweitliquidester; Kraken-xStocks-Perps beweisen Nachfrage nach Wrapper-Referenz-Produkten |
| 11 | SPYx | M2 | ← | Engste gemessene Konvergenz (−1 bp, Messung 6) — der „ruhige" Demonstrator, dass der Index sauber auf ~0 steht |
| 12 | GOOGLx | M2 | ← | Messung 6: −64 bp gegen +71 bp bei GOOGLon = echter, dokumentierter 135-bp-Cross-Wrapper-Spread — das Unikat-Produkt an seinem besten Beispiel |
| 13 | GOOGLon | M2 | ← | Die Gegenseite desselben belegten Spreads; zusammen erzählen #12/#13 die Konvergenz-Story komplett |
| 14 | SPCX (SpaceX) | M3 | Liquiditätsgewichteter Composite aus SPCX (Backpack, Broker-Dealer) + tSpaceX (Tessera); **SPACEX (PreStocks) ausgeschlossen** — Übertragungen öffentlich für nichtig erklärt, Kurssturz 34–40 % dokumentiert | Meistgehandelter Pre-IPO-Name (Pacifica listet SPCX, Coinbase baut SpaceX-Futures); unser Rechtsqualitäts-Register macht den Komponentenausschluss begründbar — genau das kann sonst niemand |
| 15 | ANTHROPIC | M3 | Wrapper-Composite (Komponenten nach Rechtsqualitäts-Prüfung; ggf. Single-Wrapper-Index mit nochmals halbierten Caps) | Unter den 10 aktivsten Stock-Token überhaupt (Messung 4); KI-Pre-IPO ist die nachfragestärkste Story des Zyklus — Listing aber erst nach Klärung von Emittent/Rechtsbasis (offene Frage) |

**Bewusst NICHT im Start:** GLD (Produktwunsch, aber der Pyth-Feed ist seit Wochen eingeschlafen — Messung 6; ohne Live-Feed kein M1, siehe offene Fragen) · INTC/AMD/AMZN/MSFT/META/GOOGL als M1 (Live-Feeds vorhanden — saubere Erweiterungskandidaten ab Woche 2 nach Launch, Start-Set klein halten) · MSTRx als M2 (Kandidat Nr. 6, dokumentierte −13/−17 bp, wartet auf Betriebserfahrung) · tOpenAI/tKalshi als M3 (aktiv, aber ein Rechtsqualitäts-Fall nach dem anderen).

---

## Test-Gesamtbild (Akzeptanz fürs Kapitel)

Vor Mainnet-Beta müssen grün sein: alle [U]-Tests der Matrix in LiteSVM (Anchor v1 bringt das Tooling mit), die [I]-Drills 2, 6, 10, 15, 23 einmal auf Devnet durchgespielt (Chaos-Drill mit echtem Prozess-Kill), die [S]-Simulationen 3 und 12 als reproduzierbare Skripte im Repo (Stil: `npm run measure`-Tradition — Messung 8 „Manipulations-Ökonomie je M2-Wrapper" und Messung 9 „Gap-Verteilung der Start-Ticker über 5 Jahre" als Grundlage der finalen Caps).

---

*Quellen der Web-Recherche:* [Pacifica Terms of Use](https://app.pacifica.fi/term) (Restricted Jurisdictions inkl. VPN-Verbot) · [Jupiter Perps Fees](https://support.jup.ag/hc/en-us/articles/18735045234588-What-are-the-fees-associated-with-Jupiter-Perps) (Utilization-Borrow-Formel) · [Gains Network: First 23 Stocks](https://medium.com/gains-network/the-first-23-stocks-on-gtrade-have-launched-1a041a1ed782) (Split-Rebasing, Eröffnungssperren vor Earnings/Dividenden) · [Ostium Docs](https://ostium-labs.gitbook.io/ostium-docs) / [Markets](https://docs.ostium.com/traders/reference/markets) (3 bp Open, SOFR-Rollover, Handelszeiten, non-US) · [Pyth Price Feeds Doku](https://docs.pyth.network/price-feeds) (keine dokumentierte Corporate-Action-Bereinigung — Feeds folgen Prints).
### Kapitel-3-Entscheidungen

1. **M1-Index = Total-Return-Rate** (`ref × adjustment_factor`, Splits UND ordentliche Dividenden als Faktor): Bei Oracle-Ausführung ohne eigene Preisfindung wäre ein PR-Index eine planbare Ex-Tag-Arbitrage gegen den Vault; ein Mechanismus deckt beide Corporate Actions, null Positions-Mutation, CF-Benchmarks-TR und der Wrapper-Multiplikator sind die Blaupausen.
2. **Pyth ist NICHT splitbereinigt** (geprüft: keine dokumentierte CA-Behandlung, Feeds folgen Prints) → eigener Adjustment-Faktor je M1-Markt, `PAUSED_CA`-Fenster um den Ex-Tag.
3. **M2-Pending-Multiplikator-Fenster = Handelspause, JA**: zwischen `effectiveTs` und Börsen-Re-Basing wäre `fair` um den Split-Faktor falsch → Fake-Konvergenz-Sprung; Pause von effectiveTs−6h bis erster Post-Split-Print + |D| < 500 bp stabil 15 min.
4. **Kein ADL**: Profit-Cap +300 % Margin + Reserven-Utilization (Reserve = 3×Margin) machen die Max-Vault-Verbindlichkeit exakt bekannt; Vorbilder (Jupiter/GMX/Gains) haben ebenfalls keins; Komplexität im 5-Wochen-Fenster unverantwortlich.
5. **Wasserfall fest**: Margin der Position → Insurance-Fund → Vault-NAV (implizit über Share-Preis) → Extremfall Global-Settlement mit pro-rata-Haircut NUR auf unrealisierte Gewinne; Trader-Prinzipal via getrenntem Margin-Escrow unantastbar.
6. **Eigener Insurance-Fund: JA, Ziel 5 % TVL**, gespeist aus 30 % Trading-Fees + 70 % Liquidation-Fees; darunter 1 % TVL = Vorsichtsmodus mit halbierten OI-Caps.
7. **„5x offen / 2x Börse-zu" = Eröffnungs-Cap**, kein Auto-Flat bestehender 5x-Positionen (Ostium-Auto-Flat verworfen: eigener Crank + schlechte UX; Gap-Risiko trägt MM-Puffer + Earnings-Override + Insurance) — Auslegung von Armin zu bestätigen.
8. **Wochenend-Modell M1 = Index eingefroren + handelbar bei 2x** (gTrade-Freeze × Ostium-light), Montags-Gaps via Gap-Staging (max 7,5 %/Update, ≥30 s Abstand) — die SK-Hynix-Absicherung.
9. **Volle statt partieller Liquidation in v1**, permissionless mit Bounty (30 % der 1 %-Liq-Fee, Floor 1 USDC): kleine Positions-Caps machen partiell unnötig, weniger Pfade = weniger Bugs.
10. **Kein klassisches Funding**: Utilization-Borrow-Fee auf beide Seiten (Jupiter-Formel als Vorbild), Skew über Seiten-Caps (7,5 %/1 %/2,5 % TVL) — konsequentes JLP-Modell.
11. **M2-Index aus Mid der impact-gewichteten Buy+Sell-10k-Quotes + EWMA 10 min + Clamp 250 bp + Hard-Band ±2.500 bp + OI-Cap 2 % TVL**: macht den JELLYJELLY/POPCAT-Vektor unwirtschaftlich (Angreifer-Max-Gewinn ≪ Kosten, beide Quote-Seiten zu bewegen).
12. **M2-Zwangs-Settlement bei Ampel-Verlust: Reduce-Only sofort, Settlement nach 7 Tagen zum 24h-TWAP VOR dem Downgrade** (nie letzter Print), Re-Upgrade bricht ab.
13. **Publisher-Sicherheitsmodell**: normale signierte Ixs (kein off-chain Payload → kein Replay), Sequence/Time-Monotonie gegen Reordering, asymmetrische Autoritäten (Hot Key darf nur eskalieren, Multisig deeskaliert/parametriert) — begrenzter Schaden bei Key-Kompromittierung (Ostium-Lektion).
14. **M3 startet bei 2x** (unteres Ende der Vorgabe 2–3x), SPACEX/PreStocks aus dem SPCX-Composite ausgeschlossen (öffentlich bestrittene Übertragungen).
15. **LP-Schutz: Request→Claim 24 h + Claim-Gate (U ≤ 85 %, kein Markt > 1 h frozen)**, FCFS statt Pro-rata, NAV zum Claim-Zeitpunkt.
16. **Geo-Block nach Pacifica-Vorlage** (US, CU, IR, AF, SY, KP, Krim + OFAC-Comprehensive), Frontend-IP + statischer OFAC-SDN-Wallet-Abgleich; TRM/Chainalysis erst v2; Programm bleibt permissionless (ehrlich dokumentiert).
17. **Startset 15 Märkte**: 8×M1 (nur Live-16er-Feeds), 5×M2 (nur liquid + Live-Fair-Value; GOOGLx/GOOGLon wegen des gemessenen 135-bp-Spreads), 2×M3; GLD trotz Produktwunsch NICHT dabei (Feed eingeschlafen).
18. **USDC-Depeg bewusst ohne Oracle** (symmetrische Denomination, dokumentiertes Restrisiko).
### Kapitel-3-Offene-Fragen

1. **ANTHROPIC-Token (M3 #15): Emittent und Rechtsbasis ungeklärt** — welcher Issuer steht hinter dem Jupiter-Tag, SPV oder Broker-Verwahrung, gibt es Streitstände wie bei PreStocks? Ohne Klärung kein Listing; ggf. Single-Wrapper-Index mit halbierten Caps oder Start nur mit SPCX.
2. **GLD (Produktwunsch „TSLA, NVDA, SPY, GLD…")**: Pyth-Feed seit Wochen eingeschlafen (Messung 6) → kein liquidations-tauglicher Index. Optionen: warten, ob ein Dritt-Cranker zurückkommt / Finnhub-delayed-Sondermodus (Reduce-Only-artiger Markt, unschön) / streichen. Armin-Entscheidung.
3. **Kritische Fremd-Abhängigkeit der 16 Live-Feeds**: die On-Chain-Pyth-Konten crankt ein unbekannter Dritter; ohne Pyth Pro können wir NICHT selbst nachschieben. Matrix #23 fängt den Ausfall ab (Delayed-Modus → Settlement nach 5 Handelstagen), aber strategisch: Budget für Pyth Pro (ab $500/Monat) oder Index-Zulieferer-Deal (Option C aus PERPS-RESEARCH) mittelfristig klären.
4. **Finnhub-Lizenz**: erlauben die Free-/Paid-Tier-Terms die Verwendung als (Backstop-)Referenz für ein Derivate-Settlement und die Redistribution der abgeleiteten Rate? „Display use" vs. „derived data" ist bei Marktdaten der klassische Fallstrick — vor Mainnet prüfen.
5. **Auslegung „2x Börse-zu" bestätigen** (Entscheidung 7): nur Eröffnungs-Cap, bestehende 5x-Positionen laufen über Nacht/WE weiter — oder wollte Armin Ostium-artiges Auto-Flat/Zwangs-Deleveraging? Design ist auf Ersteres gebaut.
6. **DE/EU-Regulatorik**: MiFID-II-Derivate auf Wertpapiere, Betrieb aus Deutschland → vor öffentlichem Mainnet Rechtsberatung (Betreiberkonstrukt offshore? DE/EU-Frontend-Block?). Für Devnet/Hackathon unkritisch, aber die Entscheidung terminieren.
7. **Messung 8 (vor M2-Cap-Finalisierung)**: Manipulations-Ökonomie je Start-Wrapper konkret durchrechnen (Kosten, beide 10k-Quote-Seiten über ein 10-min-EWMA-Fenster × bp zu verschieben, gegen Max-Angreifer-PnL bei Cap 1.000 USDC × 2x) — die 2 %-TVL/1.000-USDC-Caps sind konservative Platzhalter, keine gemessenen Werte.
8. **Messung 9 (vor M1-MM-Finalisierung)**: historische Overnight-/Earnings-Gap-Verteilung der 8 Start-Ticker über ~5 Jahre → validiert MM 5 %, Earnings-Override 3x und das Insurance-Ziel 5 % TVL empirisch.
9. **Vault-NAV-Definition bei teilweise eingefrorenen Märkten**: v1-Regel „Claim-Sperre wenn ein Markt > 1 h frozen" ist grob (ein toter Kleinmarkt blockiert alle LPs). Verfeinerung (NAV mit konservativem Malus je frozen Markt statt Vollsperre) als v1.1-Kandidat — Orchestrator sollte entscheiden, ob die Grobregel für den Hackathon reicht.
10. **Squads-Multisig-Besetzung**: 2/3 setzt drei vertrauenswürdige Signer voraus — wer außer Armin? Für den Hackathon notfalls 1/1 mit dokumentiertem Upgrade-Pfad, aber das schwächt Matrix #20/#21 und muss im Pitch ehrlich benannt werden.
11. **Pyth-Confidence-Schwelle 50 bp**: Plausibilitätswert, nicht gemessen — gegen reale Confidence-Verteilung der 16 Live-Feeds über eine Handelswoche kalibrieren (Mini-Messung im bestehenden Worker möglich).
---

# Kapitel: Perp-Integration ins fairwert-Terminal — UX, Wallet, Backend, Fahrplan, Colosseum

Verbindliche Rahmenbedingungen (fix, aus dem Entscheidungsprotokoll des Orchestrators): Colosseum-Fall-Hackathon 28.09.–02.11.2026 · Anchor v1 · Peer-to-Pool (USDC-LP-Vault als Gegenseite, JLP-Muster, kein Orderbuch) · cash-settled USDC · drei Markttypen M1/M2/M3 · Anti-Positionierung „kein Casino, jeder Indexpreis öffentlich herleitbar". Dieses Kapitel baut ausschließlich auf der bestehenden Maschine auf (Referenzraten-Worker, Ampel, Multiplikator, 10k-Quotes, ws-fanout, Neon+Redis+Railway).

---

## A. UX/Frontend — Perps sind ein Feature des Terminals, kein zweites Produkt

### A.0 Leitprinzipien (aus DESIGN.md abgeleitet, verbindlich)

1. **Kein neues Design-Vokabular.** Alles aus den bestehenden Bausteinen: `.panel`, `.statstrip`, `table.data`, `.chip[data-active]`, `.btn`/`.btn-ghost`, `.ampel`, `.live-dot`, `.mono`, `fmt.ts`. Kein Gradient, keine Feature-Cards, keine Scroll-Animationen.
2. **Farb-Semantik erweitert, nicht gebrochen:** Long/Short ist *Richtungs*-Semantik → die Seiten-Chips dürfen im aktiven Zustand `--pos`/`--neg` als Text-/Border-Akzent tragen (wie Spread-Werte). Der Submit-CTA bleibt **violett** (Interaktion). Liquidationswarnung nutzt `--neg` als Textfarbe, nie als Fläche.
3. **Ehrlichkeit vor Suggestion:** Jeder Index-Preis trägt Alters-Badge und Quelle („Index · Pyth on-chain · vor 4 s" bzw. „Index · Finnhub delayed 15 min"). Börse zu ⇒ expliziter Zustandstext, kein stilles Weiterlaufen. Liquidationspreis steht **vor** dem Öffnen da, nicht im Kleingedruckten.
4. **Jeder Markt verlinkt seine Herleitung:** „Wie wird dieser Index berechnet?" → öffentliche Methodik-Seite mit Formel + `index-history`-API-Link. Das ist die Anti-Casino-Positionierung als UI-Element.
5. **Kategorien nie mischen** (DESIGN.md Regel 4): M1/M2/M3 haben eigene Panels mit eigenem Wording; M2 handelt *bp*, nicht *$* — das darf nie verwechselbar aussehen.

### A.1 Trade-Panel M1 (Asset-Seite, z. B. /asset/TSLA)

Platzierung: Die Asset-Seite bekommt auf Desktop (≥1100 px) ein Zwei-Spalten-Layout — Chart + Tabellen links (bestehend, unverändert), rechts eine sticky Spalte ~340 px mit dem Trade-Panel. Unter 1100 px rutscht das Panel unter den Chart. Nur auf Underlyings mit aktivem Perp-Markt; sonst erscheint nichts (kein „coming soon"-Platzhalter).

```
┌─ .panel ────────────────────────────────┐
│ PERP · TSLA-USD          ● live vor 3 s │  ← .label + .live-dot[data-stale]
│ Index 312,44 $   Funding +1,2 bp/h      │  ← mono; Funding mit bpsClass
│ OI 41k/120k $ · Vault-Auslastung 34 %   │  ← .faint, dünner Meter (1px-Balken)
├─────────────────────────────────────────┤
│ [ Long ]  [ Short ]                     │  ← .chip; aktiv: --pos/--neg-Akzent
│ Einsatz  [ 250        ] USDC   (Faucet) │  ← .input mono; Faucet nur Devnet+0-Saldo
│ Hebel    [1×][2×][3×][5×]               │  ← .chip-Reihe; Börse zu: 3×/5×
│           disabled, title="Börse zu—max 2×"
├─────────────────────────────────────────┤
│ Positionsgröße        750,00 $          │
│ Entry (Index+Fee)     312,75 $          │
│ LIQUIDATION           271,90 $  −13,0 % │  ← Pflichtzeile, mono, fett;
│ Funding aktuell       +1,2 bp/h         │     Abstand <5 % ⇒ Text in --neg
│ Max. Verlust          250,00 $ (Einsatz)│
├─────────────────────────────────────────┤
│ Börse offen · Index live                │  ← Zustandszeile, ehrliche Microcopy:
│                                         │    „Börse zu — Index eingefroren
│ [  Long 3× öffnen — 250 USDC  ]         │     (Stand Fr 22:00), max 2×,
└─────────────────────────────────────────┘     Funding läuft weiter."
```

- Ohne Login: CTA = „Anmelden" (violett, öffnet das Privy-Modal — E-Mail/Google/externes Wallet; danach ist das Wallet da und der Fokus kehrt ins Panel zurück).
- Nach dem Öffnen: Inline-Bestätigung im Panel („Position offen · Signatur 5Kd…3f ↗ Solscan-Devnet") + Link „→ Positionen". Kein Modal, kein Konfetti.
- Alle Zeilen rechnen live aus dem `perp:`-WS-Kanal (A.4/C.5); Index stale ⇒ Zahlen bleiben stehen, Zustandszeile erklärt warum, CTA bleibt aktiv aber mit 2×-Cap (Öffnen bei Stale > Schwelle blockt das Programm; die UI sagt das VOR dem Klick).

### A.2 M2 — „Abweichung handeln": der Knopf direkt an der Zahl (der OMG-Moment)

Kernidee: **Der Datenpunkt wird zum Markt.** Überall, wo das Terminal heute eine Abweichung zeigt (Spread-Zelle der Wrapper-Tabelle, LiveHeader, Übersichts-Tabelle), sitzt bei den 43 Ampel-liquiden Wrappern mit aktivem Konvergenz-Markt ein kompakter Ghost-Button direkt neben dem bp-Wert:

```
│ Spread                                        │
│  −567 bp  [● liquid]  [⇄ handeln]             │  ← .btn-ghost, 11px, nur wenn
│                                               │    Markt existiert + Ampel liquid
```

Klick expandiert die Tabellenzeile (bestehender Aufklapp-Mechanismus der `WrapperTable`) direkt in das Konvergenz-Panel — kein Seitenwechsel, kein Modal. Der Weg von „ich sehe die Lüge" zu „ich handle sie" ist ein Klick.

```
┌─ Konvergenz-Markt · SNDKon-DEV ────────────────────────────────┐
│ Du handelst die ABWEICHUNG des Wrappers vom fairen Wert —      │
│ nicht den Aktienkurs. Aktuell: −567 bp.                        │
│ Index: impact-gewichtet aus unseren 10k-$-Quotes (nicht Mid).  │
│ [Wie wird der Index berechnet? ↗]                              │
├────────────────────────────────────────────────────────────────┤
│ [ Auf Konvergenz (→0) ]  [ Auf Ausweitung ]    ← vorbelegt je  │
│ Einsatz [ 200 ] USDC · Hebel [1×][2×]            nach Vorzeichen│
├────────────────────────────────────────────────────────────────┤
│ Wenn −567 → 0 bp:        ≈ +11,3 % (2×)  +22,68 $              │
│ LIQUIDATION bei          −1.150 bp                             │
│ Markt-Cap                8,4k / 25k $ belegt ▁▁▁▂              │
│ Funding                  −0,8 bp/h (zahlt Konvergenz-Seite?)   │
├────────────────────────────────────────────────────────────────┤
│ [  Konvergenz long öffnen — 200 USDC  ]                        │
└────────────────────────────────────────────────────────────────┘
```

- Vorzeichen-Logik: Wrapper unter fair (negative bp) ⇒ Konvergenz = *long* Abweichung; Wrapper über fair ⇒ Konvergenz = *short*. Die UI benennt immer beides: die Richtung im Markt („long/short Abweichung") und die Bedeutung („auf Konvergenz/Ausweitung"). Im Demo-/Pitch-Wording bleibt „short the deviation" der Hook.
- Die Beispielrechnung („wenn → 0 bp") ist Pflichtbestandteil — sie macht den abstrakten bp-Markt in einer Zeile konkret.
- Enge Caps sichtbar als Meter; Cap erreicht ⇒ CTA disabled mit ehrlichem Grund („Markt-Cap erreicht — Limit schützt den Vault").
- Auch auf der Übersichts-Seite: eine optionale Spalten-Markierung (kleiner ⇄-Punkt neben dem Spread) führt zur Asset-Seite mit geöffnetem Konvergenz-Panel (`?konvergenz=<symbol>`-Deep-Link — wichtig fürs Demo-Video).

### A.3 M3 — Pre-IPO-Trade-Flow (SPCX, ANTHROPIC)

Auf Pre-IPO-Asset-Seiten sitzt das Trade-Panel UNTER der bestehenden `PreIpoCompare`-Rechtsqualitäts-Gegenüberstellung — die Reihenfolge ist Absicht: erst die Rechtslage, dann der Markt.

Abweichungen vom M1-Panel:
- Index-Zeile zeigt die **Composite-Zusammensetzung**: „Index = liquiditätsgewichteter Wrapper-Composite: SPCX 62 % · tSpaceX 28 % · SPACEX 10 % (kein Börsenkurs existiert)". Klick → Methodik.
- **Rechtsqualitäts-Gate vor dem ersten Trade** (einmal je Browser, localStorage): Das Panel ist zunächst von einem `.panel` mit `--illiquid`-Border überlagert — kein Modal, kein Cookie-Banner-Slop, sondern drei ehrliche Sätze: (1) Die Wrapper hinter diesem Index verbriefen unterschiedliche Rechtsansprüche (Broker-Verwahrung vs. SPV, inkl. dokumentiertem PreStocks-Streitstand). (2) Der Index kann durch Wrapper-Ereignisse (Einfrierung, Rechtsstreit) springen — es gibt keinen Börsenkurs als Anker. (3) Deshalb: max 2–3×, breite Liquidationsbänder. Checkbox „verstanden" ⇒ Panel aktiv.
- Hebel-Chips nur [1×][2×] (bzw. [3×] wo konfiguriert); Liquidationsband-Anzeige mit dem Zusatz „breites Band: ±X %".

### A.4 Positionen-Seite (/positionen)

Neue Top-Level-Seite, Header-Navigation „Positionen" (nur sichtbar mit verbundener Wallet oder wenn Positionen existieren).

```
Positionen                                   ● Devnet · Wallet 7xF3…9kQ
┌ .statstrip ──────────────────────────────────────────────────────┐
│ Offen 3 │ Margin gebunden 610 $ │ PnL gesamt +38,20 $ │ Funding −1,10 $ │
└──────────────────────────────────────────────────────────────────┘
table.data:
Markt        Typ  Seite  Größe   Hebel Entry     Index(live) Liq.      Funding  PnL(live)   Alter  
TSLA-USD     M1   Long   750 $   3×    312,75 $  314,02 $ ▲  271,90 $  −0,40 $  +3,05 $ ▲   2 h    [Schließen]
SNDKon-DEV   M2   Konv.  400 $   2×    −567 bp   −404 bp ▲   −1.150 bp −0,20 $  +13,04 $ ▲  1 d    [Schließen]
SPCX-USD     M3   Short  200 $   2×    118,10 $  117,60 $    139,40 $  −0,50 $  +0,85 $     3 d    [Schließen]
```

- **Live-PnL:** kein neuer User-Kanal, keine WS-Auth. Der Client abonniert je offener Position den Markt-Kanal `perp:<marketSymbol>` (C.5) und rechnet PnL clientseitig aus Entry/Size/Funding-Index (reine, getestete Funktion — gleiche Formel wie im Programm, im shared-Package). Flash-Verhalten wie in der Wrapper-Tabelle (`FlashValue`-Muster).
- M2-Zeilen zeigen Entry/Index/Liq in **bp** — nie in $ (Verwechslungsschutz, Leitprinzip 5).
- „Schließen" expandiert die Zeile: geschätzter Erlös (Index − Fee ± Funding), dann Signieren — gleicher order/execute-Flow wie Öffnen.
- Darunter: **Historie** (geschlossene Positionen + Liquidationen aus `perp_fill`, table.data, mit Tx-Links). Liquidierte Zeilen tragen ein `.badge` „liquidiert" — Ehrlichkeit gilt auch gegen den Nutzer.
- Leerzustand: ein Satz + Link auf einen Markt, kein Illustrations-Slop.

### A.5 LP-Vault-Seite (/vault)

```
Vault — die Gegenseite                                    ● Devnet
┌ .statstrip ──────────────────────────────────────────────────────┐
│ NAV 182.400 $ │ LP-Kurs 1,0241 $ │ APR (7d, aus Fees) 9,3 % │ Auslastung 34 % │
└──────────────────────────────────────────────────────────────────┘
[ NAV-Chart, liveline-Instanz, aus vault_snapshot ]         ┌─ .panel ────────────┐
                                                            │ [Einzahlen][Abheben]│
Ehrlicher Risikotext (.panel, kein Kleingedrucktes):        │ Betrag [    ] USDC  │
„Der Vault ist die Gegenseite ALLER Trader. Trader-         │ ≈ 244,1 LP @ 1,0241 │
Gewinne sind Vault-Verluste. APR ist vergangenheits-        │ Frei abrufbar: 66 % │
basiert und keine Zusage."                                  │ [ Einzahlen ]       │
                                                            └─────────────────────┘
Darunter: Fee-Herkunft als table.data (Open/Close-Fees, Funding-Anteil,
Liquidations-Fees je Markt, 7d) — woher die APR kommt, offen aufgeschlüsselt.
```

- Withdraw bei hoher Auslastung: nur der nicht als Margin-Gegenseite gebundene Anteil ist sofort abrufbar; die UI zeigt „Frei abrufbar: X $" VOR der Eingabe (offene Frage 7: v1 = harter Cap, keine Warteschlange).
- Deposit/Withdraw laufen über denselben order/execute-Signier-Flow.

### A.6 Devnet-Banner + Faucet

- Globales, dünnes Banner über dem Header (eine Zeile, `--bg2`, kein Gelb-Alarm): „**Devnet** — alle Beträge sind Spielgeld. [Test-USDC holen]". Gesteuert über `NEXT_PUBLIC_CLUSTER=devnet`; auf Mainnet (nicht in diesem Scope) verschwindet es.
- Faucet-Knopf: `POST /api/faucet` (Devnet-only, Rate-Limit je Wallet+IP, Server hält die Mint-Authority des Test-USDC-Mints) → 1.000 Test-USDC. Zweitplatzierung im Trade-Panel, wenn USDC-Saldo = 0 („Kein Test-USDC — Faucet"). Für Judges ist der Weg „Anmelden (Google oder Phantom) → Faucet → Trade" in unter einer Minute machbar — das ist Demo-kritisch.

### A.7 Navigation & Übersicht

- Header ergänzt: „Positionen" · „Vault". Die Startseite bleibt die Tabelle (DESIGN.md).
- Übersichts-Tabelle: Underlyings mit Perp-Markt bekommen einen dezenten Marker (kleines ⇄ neben dem Ticker, title="Perp-Markt aktiv") — keine neue Spalte, keine Karten.
- Neue öffentliche Seite `/methodik/<markt>`: Formel, Datenquellen, Publikations-Takt, Stale-Regeln, Bounding-Band, Link auf `GET /api/perp/markets/:symbol/index-history`. Diese Seite IST das Alleinstellungsmerkmal („öffentlich herleitbar") und taucht im Demo auf.

---

## B. Wallet-Anbindung (erste im Projekt)

### B.1 Entscheidung (E3, 02.09.2026): Privy = Login + Wallet — kein wallet-adapter, kein Clerk

**Entscheidung:** `@privy-io/react-auth` v3 (Solana-Einstieg `@privy-io/react-auth/solana`) ersetzt Clerk UND den ursprünglich geplanten wallet-adapter. Ein Provider liefert beides: Login (E-Mail-OTP, Google, externes Solana-Wallet über Wallet-Standard-Connectors: Phantom, Backpack, Solflare) und für Nutzer ohne eigenes Wallet ein automatisch erzeugtes **embedded Solana-Wallet** (`embeddedWallets.solana.createOnLogin: 'users-without-wallets'`, Ethereum aus). Eine Signier-Schnittstelle für beide Wallet-Arten: `useWallets`/`useSignTransaction` aus `@privy-io/react-auth/solana` — v3 signiert **`Uint8Array`**, im Browser ist damit kein web3.js nötig. Header: `Anmelden` als `.btn-ghost` → `login()` (Privy-Modal); angemeldet = gekürzte Adresse in mono, Klick → `/account`.

**Warum das zum Server-Tx-Bau (B.2) passt:** Der Anchor-1.0-TS-Client (`@anchor-lang/core`) ist offiziell **nur mit web3.js v1 kompatibel, nicht mit Kit** — deshalb baut der Server die Transaktion (web3.js v1 + Anchor-Client) und liefert Bytes (base64); der Client dekodiert, lässt Privy signieren und schickt die signierten Bytes zurück. Client und Server teilen keinen Solana-Stack; der Kit/web3.js-Konflikt löst sich in der Trennung auf. `@solana/kit` + `@solana-program/{system,memo,token}` sind Privys Peer-Dependencies für den Solana-Einstieg und landen ausschließlich in `apps/web`. Das erprobte Signier-Muster aus `web3-equity-platform/frontend` (Privy + Solana) ist die Referenz für Stolperfallen.

**Nicht-Ziele in v1:** Keine Privy-Whitelabel-Login-UI (automatische Wallet-Erstellung gilt laut Privy nur für das Modal; das Modal wird über `config.appearance` auf Dunkel/Violett gebrandet — eigenes UI nur für Header-Button und `/account`). Kein `@privy-io/node` (Peer-Konflikt kit ^5 gegen kit 8 für react-auth) — Token-Prüfung serverseitig mit `jose` gegen Privys JWKS-Endpoint. Kein Privy-Server-Wallet, kein Gas-Sponsoring, kein Privy Home.

### B.2 Signier-Flow: Tx-Bau **serverseitig**, Muster = Jupiter-Ultra order/execute (existiert schon im Haus)

```
Client                          Next-API (Server)                     Chain
  │ POST /api/perp/order          │                                     │
  │ {market,intent:open|close,     │ baut unsigned Tx via Anchor-Client │
  │  side,sizeUsdc,leverage,owner} │ (IDL server-side, Index-Quote,     │
  │◀── {orderId, txB64, quote:     │  Liq-Preis, Fees), simuliert,      │
  │     entry, liqPrice, fees,     │ orderId 60s-TTL in Redis           │
  │     fundingRate}               │                                     │
  │ wallet.signTransaction(tx)     │                                     │
  │ POST /api/perp/execute         │ Guard: Index seit order um > X bp  │
  │ {orderId, signedTxB64}         │ bewegt ⇒ 409 + Re-Quote.           │
  │◀── {signature}                 │ sendRawTransaction (Helius),        │
  │                                │ confirm, perp_fill schreiben ──────▶│
```

Warum serverseitig statt Client-Bau (dem web3-equity-Muster):
1. **Ein Muster für alles** — der Spot-Swap (Jupiter Ultra `/order`→signieren→`/execute`) funktioniert exakt so; Perp-Open/Close, Vault-Deposit/Withdraw und Faucet laufen über denselben Zwei-Schritt. Ein Flow, ein Test-Setup.
2. IDL, Account-Resolution und Risk-Preview (Entry/Liq/Fees) bleiben serverseitig — der Client zeigt nur an, was der Server verbindlich vorrechnet; die Zahl im Panel und die Zahl in der Tx können nicht divergieren.
3. Re-Quote-Guard gegen Stale-Signaturen (Index bewegt sich zwischen Quote und Signatur) ist serverseitig trivial, clientseitig nicht.
4. Nicht-verwahrend bleibt es trotzdem: Der Server hält keine Nutzer-Keys, er baut nur unsignierte Transaktionen; der Nutzer signiert in der Wallet (Anzeige der Programm-Interaktion inklusive).

Client-seitiger Bau (Anchor im Browser) bleibt als dokumentierter Fallback, falls der Roundtrip in V2 Probleme macht — das Muster liegt kopierfertig in `web3-equity-platform/frontend/lib/solana/`.

**Umgesetzter Kontrakt (Durchgang 3, 03.09.2026) — weicht vom Diagramm oben ab:** `POST /api/perp/tx`
(diskriminierte Union `open | close | add_collateral | remove_collateral | lp_deposit | lp_withdraw | lp_claim`,
Beträge als e6-Strings) liefert `{ transaction (base64, unsigniert), lastValidBlockHeight }`; das Signat
geht an den bestehenden generischen `POST /api/tx/execute` (derselbe wie Memo/Faucet). **Kein `orderId`,
kein Redis-TTL, kein serverseitiger Re-Quote-Guard:** den Schutz gegen Index-Bewegung zwischen Vorschau und
Signatur übernimmt das `price_limit` IN der Instruktion (Exec ± 50 bp, Programm lehnt mit
`PriceLimitExceeded` ab), die Lebensdauer der Signatur begrenzt der Blockhash (~60–90 s). Die Vorschau im
Panel rechnet clientseitig mit denselben Programm-Formeln (`shared/perp/math`, gegen die LiteSVM-Handzahlen
getestet) — Punkt 2 („Zahl im Panel und Zahl in der Tx können nicht divergieren") gilt über die geteilte
Mathematik statt über einen Server-Quote. `perp_fill` schreibt `/api/tx/execute` nach der Bestätigung aus
den Programm-Events; der Worker-Loop `perp-fills` trägt Fehlendes über die Collateral-Vault-Signaturen nach.

### B.3 Konto & Profil — Privy-Konfiguration, Env, Server-Auth, `/account`

**Privy als Dienst in eigenem React-Root (umgesetzt 02.09.2026; Messung vorher: Privy = ~660 kB gzip auf jeder Seite):** Die Hauptseite importiert Privy nirgends. `lib/privy-service.ts` (leicht) lädt bei Bedarf `lib/privy-root.tsx` (schwer): ein zweiter React-Root mit `PrivyProviders` + Brücke; Privys Modal rendert per Portal, die Seite remountet nicht. Header-Zustand kommt vom Server: `lib/session.ts` verifiziert das `privy-id-token`-Cookie (jose + JWKS) ⇒ Konto-Link mit Adresse; sonst `SignInButton`, der den Root nachlädt, das Modal über der aktuellen Seite öffnet und nach Login hart neu lädt. Ist nur das 10-h-Identity-Token abgelaufen (Session-Cookie vorhanden), frischt `SessionRefresher` einmal still über den Root auf und rendert den Header neu. Nur `/account` mountet `PrivyProviders` im eigenen Baum (Panel braucht Hooks); Login dort mit `?login=1` + `?next=` (nur relative Pfade). Ergebnis: jede Seite ~107 kB gzip für alle, Privy nur bei Aktionen. Trade-Panel/Signieren später als weitere Methoden des Dienstes (`signTransaction(bytes)`), nie als Hooks in Seiten-Komponenten.

**Dashboard (Privy-App „Stock-Comparison", Development-Modus):**
- *Authentication → Login methods:* Email, Google, External wallets — alles andere aus (SMS aus: SIM-Swap, Privys eigene Empfehlung). „Automatically create embedded wallets on login": **Solana an, Ethereum aus**, „auch für Nutzer mit externem Wallet" aus.
- *Authentication → Advanced:* „Return user data in an identity token" **an** (Server liest die Wallet-Adresse aus `privy-id-token`, ohne Privy-API-Call). Confirmation-Modals **an** lassen (Privys Signier-Fenster ist das Wallet-Popup-Äquivalent). Reihenfolge Web2 zuerst. Guest accounts aus, Login method transfer aus.
- *App settings → Domains:* Allowed origins `http://localhost:3000` + Railway-Web-URL (später Produktions-Domain). *Clients → Default web app client:* Cookies **an**; in der Development-App setzt der Privy-Client `privy-token`/`privy-id-token` auf jeder Origin inkl. localhost.
- *App settings → Advanced:* Account merging an (E-Mail = Google-Adresse ⇒ ein Konto, ein Wallet). CAPTCHA, OAuth-Redirect-Allowlist, IP-Allowlist erst für Produktion.
- *UI components:* App-Name, Logo (PNG 180×90 unter öffentlicher URL), Brand-Farbe `#8b7bff`.
- **Ehrliche Grenze:** Echte **HttpOnly**-Cookies gibt es nur mit Production-App + eigener Base-Domain + DNS-Record (Privys Server setzt dann First-Party-Cookies); Sandbox-Domains (`*.vercel.app`, Railway-Subdomain) akzeptiert Privy nicht, Development-Apps sind auf 150 Nutzer gedeckelt. ⇒ Devnet-Phase: Dev-App + Client-Cookies. **Vor Mainnet:** eigene Domain, Production-App (zweite App-ID), HttpOnly, OAuth-Redirect-Allowlist, Turnstile-CAPTCHA, MFA (TOTP/Passkey) für Wallet-Aktionen.

**Env:** `NEXT_PUBLIC_PRIVY_APP_ID`, `NEXT_PUBLIC_PRIVY_CLIENT_ID` (beide für den Browser bestimmt — Schutz sind die Allowed Origins), `PRIVY_APP_SECRET` (nur Server, in v1 ungenutzt: Reserve für Privy-API-Calls). Clerk-Variablen entfallen überall (`.env.local`, `.env.example`, `Dockerfile.web`-ARGs, Railway-Service-Variablen).

**Server-Auth:** `apps/web/lib/auth.ts` → `getViewer(request)`: `privy-id-token` (Cookie oder Header) mit `jose` gegen `https://auth.privy.io/api/v1/apps/<appId>/jwks.json` prüfen (iss `privy.io`, aud = App-ID), Claims per Zod ⇒ `{ userId, wallets[] }` oder `null`. **Kein Middleware-Layer** — alle Seiten bleiben öffentlich; nur Endpunkte, die einen Nutzer brauchen (Faucet, Positions-Historie), rufen `getViewer` selbst.

**`/account` (Profil — minimal, ausschließlich DESIGN.md-Bausteine):**
```
Konto                                                        ● Devnet
┌ .statstrip ──────────────────────────────────────────────────────┐
│ USDC (Devnet) 0,00 │ SOL 0,000 │ Offene Positionen 0 │ Wallets 1 │
└──────────────────────────────────────────────────────────────────┘
┌ .panel ──────────────────────────────────────────────────────────┐
│ ANGEMELDET ALS   armin@… · Google                                │
│ WALLET           7xF3…9kQ  (embedded)   [kopieren] [Solscan ↗]   │
│                  [Private Key anzeigen]                          │ ← Privy-Export-Modal
│                  „Öffnet ein Privy-Fenster auf anderer Origin —  │    (fremde Origin)
│                   fairwert sieht den Schlüssel nie."             │
│ EXTERNE WALLETS  Phantom 4hG…2Lp  [trennen]  ·  [verknüpfen]     │
├──────────────────────────────────────────────────────────────────┤
│ Sitzung seit 2 h                                    [Abmelden]   │
└──────────────────────────────────────────────────────────────────┘
```
- Public Key = Adresse, voll lesbar (öffentliche Information). Private Key **nie im DOM, nie in einer Response** — ausschließlich `exportWallet()` aus `@privy-io/react-auth/solana`; Privy: „assembled on a different origin than your app's origin … neither you nor Privy can ever access your user's private key". Solana-Export nur als Base58-Key, keine Seed-Phrase (Derivation-Path-Problem, Privy-Doku).
- Salden aus dem Devnet-RPC über eine Server-Route (10 s Cache); der Faucet-Knopf aus A.6 bekommt hier seine Zweitplatzierung.
- Kein Einstellungs-Wildwuchs: keine Theme-Wahl, keine Benachrichtigungen, keine Sprache. Settings wachsen nur mit echtem Bedarf (Watchlist/Alerts sind spätere Features).

**Erfolgskriterium Wallet-Schritt (vor allem anderen):** Frisches Browser-Profil: Google-Login → embedded Wallet existiert (< 30 s) → Adresse auf `/account` → „Private Key anzeigen" öffnet das Privy-Modal, DevTools (Elements/Network/Storage) enthalten den Key nirgends → Phantom als externes Wallet verknüpft → Abmelden/Anmelden behält das Wallet → identisch auf Railway. Erst dann Faucet, Programm, Trade-Panel.

---

## C. Backend-Erweiterungen

### C.1 Programm-Skizze (Kontext, Detail-Design ist ein eigenes Kapitel)

Anchor v1, ein Programm: `Vault` (USDC-ATA + LP-Mint, NAV = USDC ± unrealisierte Trader-PnL-Reserve), `Market` je Markt (Typ, Index-Wert + Publish-Ts + Stale-Flag, kumulativer Funding-Index, OI long/short, Caps, Hebel-Limits, Bounding-Band-Parameter), `Position` (PDA `[owner, market]` — **eine Position je Wallet+Markt, isolated margin**). Instructions: `init_vault`, `init_market`, `publish_index` (nur Oracle-Authority; clamp't Δ pro Update aufs Bounding-Band — die SK-Hynix-Lektion on-chain), `deposit`/`withdraw` (LP), `open_position`, `close_position`, `liquidate` (permissioned Keeper v1). Funding läuft als kumulativer Index im `publish_index` mit — kein Settle-Crank pro Position.

### C.2 Neue Worker-Jobs (Feature-Ordner `apps/worker/src/perp/`, Namensschema wie `pricing/*.job.ts`)

| Job | Takt | Aufgabe |
|---|---|---|
| `oracle-publisher.job` | M1 heißer Kern ≤10 s; M2 gekoppelt an Quote-Frische; M3 60 s | Liest die **bestehende** Referenzrate (On-Chain-Pyth 16 live, Finnhub delayed mit Stale-Flag), M2: Impact-gewichteter Index aus den 10k-Quotes (Abweichung in bp), M3: liquiditätsgewichteter Wrapper-Composite. Schreibt (a) on-chain via `publish_index`, (b) `perp_index_point` in Neon, (c) `perp:<symbol>`-Publish auf Redis. Stale ⇒ publiziert Stale-Flag, nie einen erfundenen Preis. Bounding-Band-Clamp doppelt: im Job UND im Programm. |
| `liquidation-keeper.job` | 10–15 s | Health-Check aller offenen Positionen aus `perp_position` (DB-Cache, nicht getProgramAccounts im Loop) gegen den aktuellen Index; unter Maintenance-Margin ⇒ `liquidate`-Tx aus dem Keeper-Wallet (hält nur Fee-SOL). Doppel-Check on-chain (Programm rechnet selbst nach — Keeper kann nichts Falsches liquidieren, nur zu spät sein). |
| `settlement.job` (Indexer) | 15–30 s | Pollt Programm-Tx-Signaturen (getSignaturesForAddress) + Account-Zustände; schreibt `perp_position` (Upsert), `perp_fill` (Events: open/close/liquidation), `vault_snapshot` (NAV, LP-Kurs, OI, Fees kumuliert). Quelle der Wahrheit ist die Chain; die DB ist Cache + Historie. |
| `funding.job` | stündlich | Berechnet die Funding-Rate je Markt (OI-Imbalance/Premium-Formel aus dem V3-Risk-Spec) und übergibt sie dem nächsten `publish_index`. Devnet-Skala: bewusst simpel. |

### C.3 Neue DB-Tabellen (Neon; Hypertables wo Zeitreihe)

Entscheidung: **weder on-chain-only noch DB-authoritativ** — Chain = Source of Truth, DB = Indexer-Cache. On-chain-only scheitert an Historie (NAV-Chart, Positions-Historie, APR) und macht Keeper/UI langsam; DB-authoritativ wäre eine Lüge über ein On-Chain-Produkt.

- `perp_market` — id, type (`m1|m2|m3`), symbol, underlying_id, token_id (M2: der Wrapper), market_pubkey, max_leverage_open/closed, cap_usdc, status.
- `perp_index_point` (Hypertable) — market_id, ts, index_value, is_stale, source, inputs_json (M2: die eingegangenen Quotes; M3: Composite-Gewichte). **Das ist die „öffentlich herleitbar"-Tabelle** — jeder Tick inklusive Eingangsdaten abfragbar.
- `perp_position` — position_pubkey (PK), owner, market_id, side, size_usdc, entry_value, leverage, liq_value, funding_index_at_entry, opened_at, status (`open|closed|liquidated`), synced_at.
- `perp_fill` — Event-Log: tx_sig, position_pubkey, kind (`open|close|liquidate|deposit|withdraw`), amounts, fee_usdc, ts. Trägt Positions-Historie UND Fee-Herkunft der Vault-Seite.
- `vault_snapshot` (Hypertable) — ts, nav_usdc, lp_supply, share_price, oi_long, oi_short, fees_cum_usdc. NAV-Chart + APR (7d-Fenster, annualisiert) kommen hieraus.

### C.4 Neue API-Routen (dünne Handler + Zod, wie bestehende §12-Routen)

```
GET  /api/perp/markets                         Liste + Live-Stats (Funding, OI, Caps)
GET  /api/perp/markets/:symbol                 Detail inkl. Methodik-Metadaten
GET  /api/perp/markets/:symbol/index-history   öffentliche Index-Herleitung (Range)
POST /api/perp/order                           unsigned Tx (open|close), Quote+Liq-Preis
POST /api/perp/execute                         signierte Tx submitten + confirmen
GET  /api/perp/positions?owner=<pubkey>        offene + Historie (aus perp_position/fill)
GET  /api/vault                                NAV, LP-Kurs, APR, Auslastung, frei abrufbar
POST /api/vault/order · POST /api/vault/execute  Deposit/Withdraw, gleicher Zwei-Schritt
POST /api/faucet                               Devnet-only, Rate-Limit je Wallet+IP
```

### C.5 ws-fanout: neuer Kanal-Präfix `perp:`

- Kanal `perp:<marketSymbol>`, Payload `{market, indexValue, deviationBps|null, fundingRateBpsH, fundingIndex, oiLong, oiShort, isStale, ts}`. Publisher ist der oracle-publisher (ein Publish, drei Abnehmer: Chain, DB, WS).
- ws-fanout-Änderung ist klein: heute filtert `index.ts` hart auf den `price:`-Präfix; die Registry wird präfix-fähig (subscribe-Message `{type:'subscribe', channel:'perp:TSLA-USD'}` neben dem bestehenden Symbol-Feld — abwärtskompatibel). Der Viewer-Rückkanal bleibt: eine `perp:`-Subscription auf einem M2-Markt touched zusätzlich die Quote-Frische des zugehörigen Wrapper-Mints (Konvergenz-Panel offen ⇒ 10k-Quotes frisch — dasselbe Scheduler-Signal wie heute, stärkste Info, kostet nichts).
- **Kein Nutzer-/Auth-Kanal:** PnL rechnet der Client aus Position + Markt-Kanal (identische Formel wie das Programm, aus dem shared-Package, getestet). Ein WS bleibt anonym und pro Markt — tausend Zuschauer desselben Markts kosten weiter einen Strom.

---

## D. Fahrplan 08.09.–02.11.2026 (Meilenstein + Akzeptanzkriterium je Woche)

Kalender-Hinweis: 08.09.–27.09. sind **drei** volle Vorlauf-Wochen; die vierte ist die bereits laufende Woche (01.–07.09. = V0, Konzept-Feinschliff durch genau diesen Workflow). Hackathon-Regel beachten: gewertet wird die **im Hackathon** erbrachte Arbeit — deshalb baut der Vorlauf nur (a) Off-Chain-Infrastruktur des bestehenden Terminals (Oracle-Publisher = Erweiterung unserer laufenden Referenzrate) und (b) Wegwerf-Spikes; **das Perp-Programm-Repo startet frisch am 28.09.**

| Woche | Meilenstein | Akzeptanzkriterium |
|---|---|---|
| **V0** 01.–07.09. | Konzeptdokument komplett (dieses Kapitel + Programm-/Risk-Kapitel), Entscheidungen protokolliert. | Armin hat reviewt; offene Fragen entschieden oder terminiert. |
| **V1** 08.–14.09. | Oracle-Publisher off-chain: `perp_market`/`perp_index_point`, M1-Index (16 Pyth-live + Finnhub-delayed mit Stale-Flag), M2-Abweichungs-Index impact-gewichtet aus 10k-Quotes (3 Pilot-Wrapper), M3-Composite (SPCX); `perp:`-Kanal im ws-fanout; `/api/perp/markets` + `index-history`; Methodik-Seite v1. | Indizes für TSLA, 3 Konvergenz-Wrapper und SPCX ticken 24 h durch; Wochenend-/Stale-Verhalten korrekt (keine Phantom-Ticks, Stale-Flag sichtbar); jeder Tick samt Eingangsdaten öffentlich per API abrufbar. |
| **V2** 15.–21.09. | Wallet-Anbindung im Terminal: Privy (Login + embedded Wallet + externe Wallets, E3), Header-Button, `/account` mit Key-Export, Devnet-Banner, Test-USDC-Mint + Faucet; order/execute-Roundtrip mit einer trivialen Devnet-Tx bewiesen. Parallel: Anchor-v1-Spike im Scratch-Repo (Vault + publish_index, LiteSVM) — Lernartefakt, wird weggeworfen. | Frisches Browser-Profil: Anmelden → Faucet → signierte Devnet-Tx bestätigt, in < 2 min. Spike beantwortet: CU-Kosten publish_index, Account-Layout, LiteSVM-Testloop läuft. |
| **V3** 22.–27.09. | Risk-Spec als Papier + Property-Tests-Entwurf: Margin-/Liq-/Funding-Formeln mit durchgerechneten Beispielen (inkl. SK-Hynix-Szenario: anomaler Print bewegt den Index max Band/Update; Ostium-Szenario: kompromittierter Publisher ⇒ Clamp + Stale-Gate). Colosseum-Registrierung + offizielle Fall-Regeln lesen (sobald publiziert), Demo-Storyboard v1. | Jede Formel hat ein Zahlenbeispiel, das zwei Personen unabhängig nachgerechnet haben; Registrierung + Team-Profil auf arena.colosseum.org stehen. |
| **H1** 28.09.–04.10. | Programm-Kern (frisches Repo): `init_vault`, `deposit`/`withdraw`, `init_market`, `publish_index` mit Bounding-Band + Stale-Gate; oracle-publisher schreibt on-chain (Devnet). | LiteSVM-Tests grün (inkl. Band-Clamp-Test); Devnet: Index on-chain ≤ 10 s alt über 24 h; NAV/LP-Kurs on-chain lesbar. |
| **H2** 05.–11.10. | `open_position`/`close_position` M1 + Funding-Akkumulator + Fees→Vault; Trade-Panel auf der Asset-Seite (A.1) inkl. **Liq-Preis vor dem Öffnen**; Positionen-Seite v1 mit Live-PnL; settlement-Indexer v1. | End-to-end im Browser: TSLA-Perp öffnen → PnL tickt live → schließen → USDC zurück; Panel-Liq-Preis == Programm-Liq-Preis (Test); `perp_fill` vollständig. |
| **H3** 12.–18.10. | `liquidate` + Keeper; Vault-Seite (A.5) mit Deposit/Withdraw + NAV-Chart + APR; Härtung: Börse-zu-Cap 2×, Withdraw-Cap bei Auslastung, Re-Quote-Guard. | Künstlich unterdeckte Position wird < 60 s liquidiert (Devnet-Demo-Skript); Vault-Zyklus deposit→Fees→APR sichtbar; Wochenende 17./18.10. beweist das Börse-zu-Verhalten live. |
| **H4** 19.–25.10. | **M2 Konvergenz-Märkte on-chain** (Index in bp, enge Caps) + „Abweichung handeln"-Knopf an jeder Spread-Anzeige (A.2, inkl. Deep-Link) + **M3 SPCX** mit Composite + Rechtsqualitäts-Gate (A.3). Fr/Sa = deklarierter **Puffer** (kein neues Feature nach Do). | Der Demo-Pfad „Lüge sehen → Knopf drücken → Position offen" läuft auf Devnet mit echten Terminal-Daten in < 60 s; M2-PnL-Rechnung stimmt gegen Handrechnung. |
| **H5** 26.10.–02.11. | **Feature-Freeze Mo 26.10.** Nur noch: Politur, Pitch-Video (≤ 3 min), Technical-Demo-Video (2–3 min), Submission-Formular, README + Architekturdiagramm, Methodik-Seite final. Mi 28.10. = letzter Puffer für H4-Überläufe. **Submission spätestens So 01.11.** (Deadline 02.11. nicht ausreizen). | Submission abgeschickt; beide Videos in den Zeitlimits; ein Fremder reproduziert die Devnet-Demo nur mit README in < 10 min. |

Stretch (NUR wenn H4 am Donnerstag fertig ist): xStocks als Collateral (fair value × Haircut) — sonst Roadmap-Folie.

---

## E. Colosseum-Submission

### E.1 Recherchierte Anforderungen (Stand 01.09.2026; offizielle Fall-Regeln in V3 verifizieren)

- **Fall-Hackathon bestätigt: 28.09.–02.11.2026** (Colosseum-Blog „2026 Hackathons").
- Submission über arena.colosseum.org (Projekt-Seite/Formular), Bestandteile: **(1) Pitch-Video max 3 min** — erstes, was Judges sehen; Team-Background, Problem, Zielnutzer, Validierung, Vision; Slide-Deck mit Voiceover ist ausdrücklich okay, Narrativ schlägt Produktionsqualität. **(2) Technical-Demo-Video 2–3 min** — Implementierung, Solana-Integration, On-Chain-Logik, Architektur-Entscheidungen und Priorisierung. **(3) GitHub-Repo** mit im Hackathon entstandenem Code. **(4) Formularfelder vollständig ausfüllen** (leere optionale Felder gelten als Fehler); Judges Zugriff auf Doku/Repo geben. Optional: wöchentliche Video-Updates erhöhen Sichtbarkeit.
- Judging-Realität: **3–5 Minuten pro Projekt**; „wenn man in 60 s nicht versteht, was du gebaut hast, hast du verloren". Working Demo auf Devnet/Mainnet > perfekte Architektur; klares Problem > beeindruckende Technik; echte Solana-Integration zählt.
- Projekt-Regeln (aus FAQ/Guides, im offiziellen Fall-Rules-PDF gegenprüfen): neue Projekte, **kein vorheriges Funding**; Teams, die innerhalb von ~2 Monaten vor Start begonnen haben, sind teilnahmeberechtigt, **gewertet wird die Hackathon-Arbeit**; Solo-Founder erlaubt (Erfahrung betonen).
- Parallel-Spur: Colosseum **Eternal** (on-demand 4-Wochen-Sprint, $250k Pre-Seed + Accelerator) existiert ganzjährig — Fallback, falls der Hackathon-Termin platzt.

Quellen: [Colosseum: Perfecting Your Hackathon Submission](https://blog.colosseum.com/perfecting-your-hackathon-submission/) · [Colosseum Codex: 2026 Hackathons](https://blog.colosseum.com/2026-hackathons-updraft-course-offline-signer-cli/) · [Superteam Canada: How to win a Colosseum hackathon](https://github.com/SuperteamCanada/how-to-win-colosseum-hackathon) · [colosseum.com/hackathon](https://colosseum.com/hackathon) · [Renaissance Official Rules 2024 (PDF, Muster für Fall-Regeln)](https://arena.colosseum.org/rules/Renaissance%20Hackathon%20Official%20Rules%202024.pdf)

### E.2 Demo-Drehbuch (Technical Demo, 3:00 — „Lüge sehen → Knopf drücken → Konvergenz verdienen")

| Zeit | Bild | Ton (Kernsatz) |
|---|---|---|
| 0:00–0:20 | Terminal live: Wrapper-Tabelle, ein echter Spread (z. B. −567 bp) mit Ampel + Liquidität daneben. | „Dieser tokenisierte Aktien-Token notiert 5,7 % unter seinem fairen Wert — on-chain beweisbar. Bis heute konnte man damit: nichts tun." |
| 0:20–0:50 | Methodik-Seite: fair = Referenzkurs × On-Chain-Multiplikator; Impact-Quotes statt Mid; `index-history`-API. | „Unser Terminal publiziert diese Referenzrate bereits — offen, jeder Tick herleitbar. Andere Perp-Venues verloren 2026 $57M und $24M an ihre Oracles. Unser Index IST das Produkt." |
| 0:50–1:40 | **Der OMG-Moment:** Klick auf „⇄ handeln" direkt an der Abweichungszahl → Konvergenz-Panel → 200 USDC, 2×, Liq-Preis in bp sichtbar → Wallet-Popup → signiert → Position offen. | „Der Datenpunkt wird zum Markt: long auf die Konvergenz, cash-settled in USDC, gegen den LP-Vault. Liquidationspreis VOR dem Öffnen. Kein Orderbuch, kein 100x." |
| 1:40–2:20 | Positionen-Seite: eine früher eröffnete Position, deren Abweichung konvergiert ist — PnL grün, live tickend → schließen → USDC im Wallet. Schnitt: Vault-Seite (NAV, APR aus Fees). | „Konvergenz passiert, weil Arbitrage sie erzwingt — der Trade verdient sie. Die Gegenseite ist ein transparenter USDC-Vault, dessen APR aus echten Fees kommt." |
| 2:20–3:00 | Drei-Märkte-Übersicht: M1 Index-Perp TSLA (5×), M2 Konvergenz (Welt-Unikat), M3 SPCX-Composite mit Rechtsqualitäts-Gate. Schluss-Standbild: Formel + Repo-Link. | „Drei Markttypen auf einer offenen Referenzrate, konservative Hebel, Anchor v1 auf Devnet. Jeder Indexpreis öffentlich herleitbar — das ist der Unterschied." |

Produktion: vorbefülltes Devnet-Wallet, Priority Fees, zweiter vorbereiteter Take als Fallback; die „konvergierte Position" wird Tage vorher real eröffnet (kein Fake — Devnet-Historie zeigbar).

### E.3 Pitch-Video-Kernfolien (≤ 3 min, Voiceover über Slides)

1. **Titel + Team** — fairwert: das Terminal, das tokenisierten Aktien den fairen Wert nachrechnet. Solo-Founder mit gelaufener Plattform (Registry 1.190 Token, 7 publizierte Messkampagnen) — Shipping-Beweis.
2. **Problem** — $10 Mrd. tokenisierte Equities auf Solana, aber Referenzpreise sind paywalled; gemessene Abweichungen bis −38 %; und es gibt keinen Aktien-Perp-Venue auf Solana (Blockworks benennt die Lücke).
3. **Lösung** — Perps direkt auf die eigene, offene Referenzrate; der Abweichungs-Datenpunkt bekommt einen Handeln-Knopf.
4. **Das Unikat** — Konvergenz-Märkte auf die Wrapper-Abweichung: in 17 Venues, allen Dokus, null Treffer. Mechanik-Skizze in einem Bild.
5. **Warum unser Index gewinnt** — SK Hynix ($57M) und Ostium ($24M) waren Oracle-Versagen; niemand rechnet den Token-2022-Multiplikator ein (CF Benchmarks validiert unsere Mechanik); bei uns: impact-gewichtet, gebändert, stale-ehrlich, öffentlich.
6. **Markt + Traction** — RWA-Perps $821 Mrd./5 Monate, Aktien-Anteil 5,7× gewachsen; unser Terminal läuft live mit echten Spreads.
7. **Architektur** — Anchor v1, Peer-to-Pool-USDC-Vault (JLP-Muster), 3 Markttypen, max 5×/2×-Börse-zu, Devnet.
8. **Modell + Weg** — Trading-Fees an den Vault, Grant-Spur (Superteam/Foundation), Audit → Mainnet; Vision: die offene Equity-Referenzrate als Solana-Standard.

---

## F. Nicht-Ziele der 5 Hackathon-Wochen (bewusst NICHT gebaut)

1. **Kein Mainnet, kein echtes Geld** — Devnet only; ein USDC-Vault mit Liquidationen ohne Audit wäre genau der Leichtsinn, den unsere eigene Research dokumentiert.
2. **Kein Orderbuch, kein Matching, kein RFQ** — Peer-to-Pool ist entschieden.
3. **Kein Hebel > 5× (M1) / 2× (M2) / 3× (M3), keine Meme-/Krypto-Märkte** — Anti-Casino ist Positionierung, nicht Verzicht.
4. **Kein Cross-Margin, kein Multi-Collateral** — isolated, USDC only; xStocks-Collateral (fair value × Haircut) ausschließlich als Stretch/Roadmap-Folie.
5. **Kein permissionless Market-Listing** — Märkte sind kuratiert (unsere Ampel entscheidet), kein Percolator-Konkurrent.
6. **Keine Partial Liquidations, kein Insurance Fund, kein ADL** — v1: volle Liquidation, Vault trägt Restrisiko, dokumentiert statt versteckt.
7. **Kein eigenes 24/7-Preismodell (EWMA über eigenes Buch)** — Börse zu ⇒ Index eingefroren + 2×-Cap (Ostium-Lektion), nicht XYZ-Modell nachbauen.
8. **Kein Pyth-Pro-Abo, kein neuer Oracle-Provider** — die bestehende Rate (On-Chain-Pyth 16 + Finnhub delayed) ist die Quelle; Long-Tail ohne Referenz bekommt schlicht keinen M1-Markt.
9. **Keine Funding-/Basis-Analytics gegen fremde Venues** (Research-Option B) — Terminal-Feature für später.
10. **Kein Mobile-App-Layout-Feinschliff, keine i18n-Infrastruktur** — Desktop-Terminal zuerst (Sprach-Frage siehe offene Fragen).
11. **Keine Token/Points/Governance, kein Referral** — nichts, was nach Airdrop-Farm riecht.
12. **Keine Geo-/Compliance-Maschinerie** über einen ehrlichen Devnet-/Nicht-Angebots-Hinweis hinaus.
13. **Kein Geyser/Streaming-Umbau, keine neue DB/Infra** — Railway/Neon/Redis/BullMQ bleiben exakt wie sie sind; der Perp-Teil ist ein weiterer Feature-Ordner, kein Replatforming.
14. **Keine User-/Strategie-Vaults in v1 — aber fest auf der Roadmap (Armin, 02.09.2026).** Hyperliquid-Muster: jeder kann einen Vault eröffnen, andere zahlen ein, der Leader handelt mit dem gepoolten USDC unsere Märkte; PnL anteilig, Leader-Gewinnbeteiligung (HL: 10 %), Leader-Mindestanteil (HL: 5 %), kurze Sperre für Einzahler. Kommt NACH dem Kern (Protokoll-Vault + Trading), darf auch noch während des Hackathons gebaut werden, wenn der Kern steht. Bis dahin: Protokoll-Vault = HLP-Rolle ohne Strategien, weil bei uns der Vault selbst die Gegenseite ist.
### Kapitel-4-Entscheidungen

1. **Wallet-Stack (E3, 02.09.2026): Privy.** `@privy-io/react-auth` v3 = Login + embedded Solana-Wallet + externe Wallets (Wallet-Standard-Connectors) in einem Provider; signiert `Uint8Array` ⇒ Browser ohne web3.js. Server baut Tx mit web3.js v1 + Anchor-v1-Client (offiziell NUR web3.js-v1-kompatibel). Ersetzt wallet-adapter UND Clerk.
2. **Gebrandetes Privy-Modal statt Whitelabel-Login:** automatische Wallet-Erstellung gilt nur fürs Modal; eigenes UI nur für Header-Button und `/account` (DESIGN.md-Bausteine).
3. **Private Key nur über Privys Export-Modal (fremde Origin)** — nie im DOM/Netz der App. Server prüft `privy-id-token` mit `jose` + JWKS, kein `@privy-io/node`, kein Middleware-Layer.
4. **Tx-Bau serverseitig** im order/execute-Zwei-Schritt (Muster = vorhandener Jupiter-Ultra-Flow) — ein Muster für Swap, Perp, Vault, Faucet; IDL + Risk-Preview server-side; Re-Quote-Guard möglich; nicht-verwahrend bleibt es.
5. **Chain = Source of Truth, DB = Indexer-Cache** (`perp_position`, `perp_fill`, `vault_snapshot`, `perp_index_point`) — on-chain-only kann keine Historie/APR/NAV-Charts, DB-only wäre unehrlich.
6. **Live-PnL clientseitig** aus Markt-Kanal + Positionsdaten (geteilte, getestete Formel) — kein Auth-WS, kein User-Kanal, Fan-out-Ökonomie bleibt erhalten.
7. **Neuer WS-Präfix `perp:<marketSymbol>`** statt Überladung von `price:`; Subscription touched als Viewer-Signal zusätzlich die Quote-Frische des M2-Wrappers.
8. **M2-UX:** „⇄ handeln"-Ghost-Button direkt an jeder Spread-Zelle (nur liquid + aktiver Markt), Panel expandiert in der Tabellenzeile (bestehender Mechanismus) — der Datenpunkt wird mit einem Klick zum Markt; Deep-Link `?konvergenz=` fürs Demo.
9. **Liq-Preis als Pflichtzeile vor dem Öffnen**, bei M2 in bp; Panel-Wert muss testbar identisch mit dem Programm-Wert sein.
10. **Farbregel-Erweiterung:** Long/Short-Chips dürfen `--pos/--neg` als Richtungs-Akzent tragen, der CTA bleibt violett — DESIGN.md-Semantik (Richtung vs. Interaktion) bleibt intakt.
11. **M3-Gate:** Rechtsqualitäts-Hinweis als Panel-Overlay mit „verstanden"-Bestätigung (einmal je Browser), Panel sitzt UNTER der PreIpoCompare — erst Rechtslage, dann Markt.
12. **Devnet:** globales Ein-Zeilen-Banner + Faucet mit eigenem Test-USDC-Mint (Server hält Mint-Authority), Zweitplatzierung im Trade-Panel bei Saldo 0 — Judge-Onboarding < 1 min.
13. **Perp-Programm-Repo startet frisch am 28.09.** — Colosseum wertet Hackathon-Arbeit; Vorlauf baut nur Off-Chain-Terminal-Erweiterung (Oracle-Publisher) + Wegwerf-Spike.
14. **Funding als kumulativer Index im `publish_index`** — kein Settle-Crank pro Position; eine Position je Wallet+Markt, isolated margin.
15. **Bounding-Band + Stale-Gate doppelt** (Job UND Programm) — direkte Umsetzung der SK-Hynix-/Ostium-Lektionen aus PERPS-RESEARCH.
16. **Feature-Freeze 26.10., Submission ≤ 01.11.** — H5 ist Video/Submission/Puffer, H4-Fr/Sa ist deklarierter Puffer; Stretch (xStocks-Collateral) nur bei H4-fertig-am-Donnerstag.
### Kapitel-4-Offene-Fragen

1. **Offizielle Fall-2026-Regeln:** Das Rules-PDF für den 28.09.-Hackathon ist noch nicht publiziert. Verifizieren (V3-Aufgabe): exakte „Pre-existing code"-Klausel (Guides sagen ~2-Monate-Regel, nur Hackathon-Arbeit wird gewertet — passt das bestehende Terminal als „Infrastruktur" darunter oder muss die Abgrenzung im Video explizit erklärt werden?), Deadline-Uhrzeit am 02.11., Track-Auswahl, Länderausschlüsse.
2. **UI-Sprache — ENTSCHIEDEN 02.09.2026 (Armin): komplette Oberfläche englisch.** Alle Routen (`/account`, `/issuers`, `/methodology`), alle Microcopy, Zahlen/Daten en-US über `lib/fmt.ts`; DESIGN.md-Regel angepasst. Code-Kommentare und Planungsdokumente bleiben deutsch. Die deutschen UI-Mockups in diesem Kapitel sind damit als Wortlaut überholt, ihre Struktur gilt weiter.
3. **Devnet-USDC — ENTSCHIEDEN 02.09.2026 (E5):** eigener Test-Mint, Mint-Authority beim Worker-Key, Faucet 10.000 USDC je Klick + einmalig 0,25 SOL je Wallet (E4).
4. **Jupiter-RPS-Budget für M2:** Konvergenz-Indizes brauchen dauerhaft frische 10k-Quotes für bis zu 43 Wrapper; heute laufen Quotes nur für Viewer + Top-25 alle 15 s. Reicht das Free-Tier (1 RPS org-weit) für Pilot-3-Märkte, und ab wie vielen M2-Märkten ist der Developer-Plan (25 $/Monat, 10 RPS) Pflicht? In V1 messen.
5. **Funding-Formel je Markttyp** (v. a. M2: Premium wogegen? OI-Imbalance allein?) und Maintenance-Margin-Sätze — wird im V3-Risk-Spec final; dieses Kapitel nimmt nur „kumulativer Funding-Index" als Mechanik an.
6. **Kalender-Diskrepanz:** Auftrag nennt „4 Wochen Vorlauf", 08.09.–27.09. sind 3 Wochen — hier gelöst durch V0 = laufende Woche (01.–07.09., Konzept). Bestätigen, dass das der gemeinten Zählung entspricht.
7. **Vault-Withdraw bei hoher Auslastung:** v1-Annahme = harter Cap „frei abrufbar", kein Queue/Cooldown. Reicht das für die Demo, oder will Armin ein Cooldown-Fenster (ehrlicher gegenüber LPs, mehr Bauaufwand)?
8. **M3 ANTHROPIC-Composite:** liquiditätsgewichteter Composite braucht ≥ 2 Ampel-taugliche Wrapper-Quellen; für SPCX belegt (Backpack/Tessera/PreStocks), für ANTHROPIC prüfen (Messung 4 zeigte ANTHROPIC in den Top-10-Aktivsten, Wrapper-Zahl/Qualität aber ungeprüft). Fallback: M3-Start nur mit SPCX, ANTHROPIC folgt bei Datenlage.
9. **Keeper-Berechtigung:** v1 permissioned (nur eigenes Keeper-Wallet darf `liquidate`). Permissionless + Incentive-Fee wäre dezentraler-erzählbar im Pitch — lohnt der Mehraufwand in H3? Empfehlung: nein (Nicht-Ziel), aber als Roadmap-Folie nennen.
10. **PnL-Reserve im NAV:** Wie unrealisierte Trader-PnL im LP-Kurs berücksichtigt wird (mark-to-index vs. nur realisierte PnL) beeinflusst Deposit/Withdraw-Fairness — gehört ins Programm-/Risk-Kapitel des Orchestrators, hier nur als Abhängigkeit markiert.
11. **Wallet-Login live umbauen — ENTSCHIEDEN 03.09.2026 (Armin): später, nicht jetzt.** Privys Modal besitzt den Wallet-Login-Flow und reagiert nicht auf Phantoms Kontowechsel (Befund: Phantom bindet die Verbindung je Tab an das zuerst verbundene Konto, Privy trennt nicht). Heutiger Stand: Brücke trennt externe Wallets nach gescheitertem Versuch, Wechsel greift nach Schließen des Modals. Zielbild wie klassische dApps: eigener Wallet-Pfad mit `useConnectWallet` + `useLoginWithSiws` (Nachricht für das tatsächlich verbundene Konto, `accountChanged`/`change` ⇒ Reconnect + neue Signatur), eigener „Connect wallet"-Knopf, Privy-Modal nur für Email/Google. Umsetzung nach dem Kern von Durchgang 3.