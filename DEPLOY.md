# DEPLOY.md — Anchor-Programm `perp` bauen, testen, auf Devnet deployen

> Runbook nach dem Muster von web3-equity-platform/DEPLOY.md, angepasst auf dieses
> Monorepo. In dieser Reihenfolge abarbeiten. Immer die **neueste** Toolchain
> (Armin, 02.09.2026: „neueste Version, um Komplikationen zu vermeiden").
> Zuletzt verifiziert: 03.09.2026 — Erst-Deploy Slot 492121571, Upgrades 492122783, 492157540,
> 492459308 und 492520136 (Earnings-Override + Event-Felder, 665 KB) in je **13–15 s** via
> TPU-Standardpfad. Die Agave-3-CLI hat beim größeren Binary den ProgramData-Account **selbst
> erweitert** (Data Length 620 808 → 655 096 → 665 464 B);
> `extend` von Hand (Schritt 2) bleibt der Fallback, falls eine CLI das nicht tut. Lehre des Tages: `--use-rpc` NICHT
> setzen — damit lief der erste Versuch 15 min und brach mit „Max retries exceeded" ab.

---

## Programm & Authority

| Programm | Program ID | Upgrade-Authority |
|---|---|---|
| perp | `AnAtru5XHKkauLQj2zgFxX9X26UK8wgFtj3eX1g7DQR1` | `A5u8zXokDHLiV7DxEhZAXZJUPzKpZNFi3Uw2kFKXG3BZ` (`~/.config/solana/id.json` = `SOLANA_PAYER_*`) |

- Programm-Keypair: `target/deploy/perp-keypair.json` (gitignored), Backup
  `~/.config/solana/perp-devnet-keypair.json`. Verlieren = neue Program ID = neues Bootstrap.
- Admin, Oracle-Authority und Faucet-Payer sind auf Devnet **derselbe** Key. Vor Mainnet:
  Admin auf Cold-Key/Multisig (`update_config` + `accept_admin`), Oracle-Hot-Key rotieren.

## Toolchain (Anchor 1.1.2 + Agave 3.1.10, per avm)

```bash
export PATH="$HOME/.avm/bin:$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
anchor --version   # anchor-cli 1.1.2  (Anchor.toml [toolchain] pinnt das)
solana --version   # solana-cli 3.1.10 (Agave)
```

- `avm use 1.1.2` schaltet Anchor; Agave hält avm über `[toolchain] solana_version`.
- `~/.cargo/bin/anchor` und `/opt/homebrew/bin/anchor` sind alte 0.30.1 — deshalb `~/.avm/bin` vorn im PATH.
- **web3-equity-platform braucht Anchor 0.30.1 + Agave 1.18.20**: dort vorher
  `avm use 0.30.1` und `agave-install init 1.18.20`, danach hier wieder zurück (`avm use 1.1.2`, `agave-install init 3.1.10`).

## RPC — Helius-Devnet, nicht der öffentliche Endpunkt

`SOLANA_DEVNET_RPC_URL` in `.env.local` (Helius-Devnet mit demselben Key wie Mainnet).
Der öffentliche `api.devnet.solana.com` verwirft Buffer-Writes und drosselt hart.

```bash
RPC=$(grep '^SOLANA_DEVNET_RPC_URL=' .env.local | cut -d= -f2-)
```

---

## Schritt 0 — Pre-flight (nur lesen)

```bash
solana address --keypair ~/.config/solana/id.json                 # muss die Authority sein
solana balance --keypair ~/.config/solana/id.json --url "$RPC"    # ≥ 10 SOL für einen Erst-Deploy (Rent ≈ 2 × Binärgröße)
solana program show AnAtru5XHKkauLQj2zgFxX9X26UK8wgFtj3eX1g7DQR1 --url "$RPC"
```
`Data Length` und `Last Deployed In Slot` notieren — Vergleich in Schritt 2/4.

## Schritt 1 — Bauen + Rust-Unit-Tests

```bash
anchor build                       # target/deploy/perp.so, target/idl/perp.json, target/types/perp.ts
cargo test -p perp --lib           # Fixed-Point/Borrow/Margin-Kontrollrechnungen
```
Null Warnungen ist der Sollzustand (Cargo.toml deklariert Anchors interne cfg-Flags).

**Achtung:** unter `programs/` darf NUR `perp/` liegen — Anchor hält jedes Verzeichnis dort
für ein Programm (`programs/<x>/Cargo.toml`). Tests liegen deshalb in `tests/perp/`.

## Schritt 2 — Programm-Tests (LiteSVM, kein Validator) + IDL-Sync

```bash
npm run perp:sync-idl              # IDL + Typen → packages/shared/src/perp/{idl.json,types.ts}
npm run test:program               # tests/perp/perp.test.ts gegen target/deploy/perp.so
```
Die Suite fährt Bootstrap → Oracle-Gates → LP → Trades → Liquidation → Bad Debt → LP-Withdraw
und prüft nach jedem Schritt die Solvenz-Invarianten (Kapitel 1 §5.3). Erwartete Zahlen sind
handgerechnet — bei Formeländerungen Kommentare in der Suite nachziehen, nicht blind anpassen.
`npm run check` enthält beides (Lint, Typecheck inkl. `tests/`, Workspace-Tests, Programm-Tests, Build).

### Größe gegen allokierten Platz prüfen (Upgrade)

```bash
stat -f%z target/deploy/perp.so                                   # neue Binärgröße
solana program show AnAtru5X… --url "$RPC" | grep "Data Length"   # allokiert
```
Ist die Binärdatei größer als `Data Length`, scheitert das Upgrade mit
`account data too small for instruction` — vorher erweitern (16 KB Puffer ist ein guter Default):
```bash
solana program extend AnAtru5XHKkauLQj2zgFxX9X26UK8wgFtj3eX1g7DQR1 16384 --url "$RPC"
```

## Schritt 3 — Deploy (resumable über kontrolliertes Buffer-Keypair)

~620 KB sind Hunderte Write-Transaktionen; der TPU-Standardpfad der CLI schreibt sie parallel
(**gemessen 15 s**). Mit eigenem Buffer-Keypair ist ein hängender Deploy durch **denselben**
Befehl fortsetzbar (nur die fehlenden Chunks werden nachgeschrieben). Kein `--use-rpc`!

```bash
solana-keygen new --no-bip39-passphrase --force --silent -o target/deploy/perp-buffer.json   # EINMAL je Deploy

solana program deploy target/deploy/perp.so \
  --program-id target/deploy/perp-keypair.json \
  --buffer target/deploy/perp-buffer.json \
  --keypair ~/.config/solana/id.json \
  --url "$RPC" \
  --with-compute-unit-price 100000 \
  --max-sign-attempts 30
```
Erfolg: `Program Id: AnAtru5X…`, Exit 0. Meldet er `N write transactions failed`,
denselben Befehl erneut ausführen (jeder Lauf macht Fortschritt). Bei einem Deploy OHNE
`--buffer` druckt die CLI im Fehlerfall eine 12-Wort-Seed-Phrase — `solana-keygen recover`
braucht ein TTY; einfacher: Buffer verwaisen lassen (Devnet-SOL) und mit Buffer-Keypair neu starten,
Rent später mit `solana program close <BUFFER> --url "$RPC"` einsammeln.

## Schritt 4 — Verifizieren

```bash
solana program show AnAtru5XHKkauLQj2zgFxX9X26UK8wgFtj3eX1g7DQR1 --url "$RPC" | grep -E "Authority|Last Deployed|Data Length"
```
`Last Deployed In Slot` muss NEUER sein als in Schritt 0; Authority = Payer.

## Schritt 5 — Bootstrap (idempotent) + Aktivierung

```bash
npx tsx scripts/perp-bootstrap.ts              # Config, LP-Vault, ein Market je perp_market-Zeile
# Publisher laufen lassen (Railway-Worker oder Smoke: scripts/run-publisher-once.ts), dann:
npx tsx scripts/perp-bootstrap.ts --activate   # pausierte Märkte mit erstem Index → Active
```
Märkte starten PAUSED; `set_market_status(Active)` verlangt einen ersten Publish
(`NeverPublished`). Parameter: `packages/shared/src/perp/params.ts` (Kapitel 3 (b)).
Nach einem Devnet-Reset: Programm neu deployen, Bootstrap erneut (legt nur Fehlendes an).
Neue Padding-Felder (z. B. `override_initial_margin_bps`) lesen auf Bestandskonten `0` = aus —
kein Migrations-Schritt nötig; der Earnings-Loop setzt sie selbst, wenn ein Fenster läuft.

### Datenbank (Historie/Snapshots)

`perp_fill` und `perp_vault_snapshot` kommen per Drizzle-Migration (`npm run db:generate` →
Datei umbenennen + Journal-Tag → `npm run db:migrate`, direkte Neon-URL). Fills schreibt das Web
nach jeder bestätigten Perp-Tx und der Keeper nach Liquidationen; Snapshots der Worker-Loop
`perp-vault-snapshot` (5 min) — die 7d-APR erscheint erst nach ≥ 1 Tag Punkten.

## Datenbank auf Railway (seit 04.09.2026)

Neon hat am 04.09.2026 das Transfer-Limit des Free-Plans gerissen und jede Verbindung
mit „exceeded the data transfer quota" abgelehnt — auch den Dump. Entscheidung Armin:
Schema und Logik neu auf Railway, ohne die alten Daten. Was sich selbst zurückholt:
Katalog (Discovery-Job), Preise/Referenzen (Sweep, Pyth, Finnhub), Index-Ticks (ab
sofort), Fills (Nachlese-Loop von der Chain), Snapshots (ab sofort). Verloren: die
Preis-Historie vor dem Umzug, Faucet-Historie (SOL-Grant wird erneut gewährt).

| Was | Wert |
|---|---|
| Dienst | `timescale` im Projekt Stock-Comparison, Image `timescale/timescaledb:2.29.2-pg17-oss` (Apache-2, kein TSL) |
| Volume | `/var/lib/postgresql/data`, `PGDATA=/var/lib/postgresql/data/pgdata` |
| Variablen | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` auf dem Dienst; Verbraucher bekommen `DATABASE_URL` als Referenz `postgresql://${{timescale.POSTGRES_USER}}:${{timescale.POSTGRES_PASSWORD}}@${{timescale.RAILWAY_PRIVATE_DOMAIN}}:5432/${{timescale.POSTGRES_DB}}` |
| Netz | Dienste über das private Netz (kein Egress); lokal + Migrationen über den TCP-Proxy des Dienstes (Dashboard → timescale → Settings → Networking → TCP Proxy, Port 5432) |

Reihenfolge nach einem Neuaufbau:

```bash
export DATABASE_URL='postgresql://fairwert:…@<tcp-proxy-host>:<port>/fairwert'   # oder in .env.local
npm run db:migrate                     # 0000 … 0006: Tabellen, Extensions, Hypertables, config-Seed
npx tsx scripts/seed.ts                # Emittenten
npx tsx scripts/db-check.ts            # Tabellen/Hypertables/Seeds prüfen
# Worker läuft: Discovery füllt underlying/token (~ Minuten), Sweep/Pyth/Finnhub die Preise,
# Ampel braucht 3 Läufe bis „liquid“ (~ 9 h) — M2-Märkte brauchen liquide Wrapper.
npx tsx scripts/seed-perp-markets.ts   # perp_market-Zeilen (ids wie on-chain: 1–7, 11–14)
npx tsx scripts/perp-bootstrap.ts      # idempotent: legt nur fehlende Market-Accounts an
```

Ohne TCP-Proxy geht dasselbe aus dem Worker-Container heraus (privates Netz):
`railway ssh --service worker -- npm run db:migrate` usw. — das Image enthält Repo und devDeps.

## Schritt 6 — Railway + Commit

Worker braucht `SOLANA_PAYER_SECRET_KEY`/`_PUBKEY`, `SOLANA_DEVNET_RPC_URL`, `TEST_USDC_MINT`;
Web `TEST_USDC_MINT`, `NEXT_PUBLIC_SOLANA_DEVNET_RPC_URL`. Der Publisher-Loop startet im Worker
automatisch, sobald Config on-chain existiert und `oracle_authority` = Payer. **Nie zwei
Publisher parallel** (lokal + Railway): der zweite kassiert `BadSequence`, harmlos, aber laut.

```bash
git add programs/ packages/shared/src/perp/ tests/ scripts/perp-bootstrap.ts apps/worker/src/oracle/ Anchor.toml Cargo.toml Cargo.lock DEPLOY.md
git commit -m "feat(perp): …"        # nur nach Armins Freigabe
```

---

## Gotchas (haben tatsächlich gebissen)

| Symptom | Ursache | Fix |
|---|---|---|
| `Error reading manifest from path: programs/<dir>/Cargo.toml` | Fremdes Verzeichnis unter `programs/` (Vitest-Cache, Tests) | Nur Programme unter `programs/`; Tests in `tests/`, Vitest `cacheDir` außerhalb |
| `Access violation in stack frame 5` bei `init_lp_vault` | Vier `init`-Token-Accounts in einer Ix sprengen den 4-KB-Stack | Alle Accounts der Ix boxen (`Box<Account<…>>`) |
| `struct takes 1 lifetime argument but 4 were supplied` | Anchor 1.x: `Context<'info, T>` statt `Context<'a,'b,'c,'info,T>` | Signatur `Context<'info, PublishIndex<'info>>` |
| `expected Pubkey, found AccountInfo` in `CpiContext::new` | Anchor 1.x: `CpiContext::new(program_id: Pubkey, …)` | `*token_program.key` übergeben |
| `unresolved import crate::__client_accounts_*` | `#[program]` braucht Glob-Re-Exports der Instruktionsmodule | `pub use instructions::…::*;` behalten, `handler` als `pub(crate)` |
| Deploy läuft > 10 min, dann `Max retries exceeded` | `--use-rpc` (Writes einzeln über den RPC statt parallel über TPU) | Flag weglassen — Standardpfad braucht ~15 s für 620 KB |
| `N write transactions failed` | Devnet/Helius verwirft Buffer-Writes | Denselben Deploy-Befehl erneut (Buffer-Keypair) |
| `account data too small for instruction` | Binärdatei größer als ProgramData | `solana program extend`, dann Deploy |
| Deploy ok, altes Verhalten im Client | IDL nicht synchronisiert | `npm run perp:sync-idl`, Typecheck |
| open/close: `ConstraintDuplicateMutableAccount` (2040) an `treasury_usdc` | Treasury war das USDC-ATA eines Wallets, das selbst handelt (Bootstrap 03.09.: Payer-ATA) — `trader_usdc` == `treasury_usdc` | Treasury = ATA des Config-PDA (Bootstrap-Default seit 03.09.); Bestand per `update_config(treasury_usdc)` umlegen. Web cached die Config 60 s |
| `next build`: `'@anchor-lang/core' does not contain a default export` / `Cannot destructure 'AnchorProvider'` | Paket ohne `exports`-Map: Webpack nimmt den ESM-Build (`module`, kein Default, kein `Wallet`), Node/tsx den CJS-Build (`main`, nur `default`) | `program.ts` löst Namespace-Import beidseitig auf; Next hält das Paket in `serverExternalPackages`; Client-Komponenten importieren NUR `perp/constants` |
| Publisher: `BadSequence` in Serie | Zweiter Publisher läuft (lokal + Railway) | Einen stoppen; die Chain ist die einzige seq-Wahrheit |
| Publisher: `IndexBandExceeded` | Sprung > Band ohne Gap-Staging | Kommt nicht vor, solange `plan.ts` das Band (90 %) einhält — sonst Bug im Planer |

## Account-Layout-Regel (Upgrades ohne Migration)

Neue Felder verbrauchen `_padding`-Bytes, `LEN` bleibt byte-identisch (kein `realloc`);
alte Konten liefern `0` — als Default behandeln. Neue Fähigkeiten als NEUE Instruktionen,
nie durch Ändern der Account-Liste/Args bestehender Instruktionen (Client-Kompatibilität).
Reservierte Puffer: Config 66 B, LpVault 39 B, LpPosition 31 B, Market 40 B, Position 30 B.
