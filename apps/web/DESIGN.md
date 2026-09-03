# fairwert — Design-Vertrag (verbindlich für jede UI-Änderung)

Dunkles, präzises **Daten-Terminal** mit Violett als Markenakzent. Die Seite
verkauft nichts — sie ZEIGT etwas (echte Preise, echte Spreads, echte
Liquidität). Der Wortmarken-Platzhalter „fairwert_" lebt in `app/layout.tsx`
(eine Stelle, leicht umbenennbar).

## Verboten (recherchierte KI-Slop-Signale — jedes einzelne ist ein Bug)

- ❌ Blau-zu-Lila-**Gradients** (Hero, Buttons, Text). Violett kommt als
  präzise Fläche/Linie vor, NIE als Verlauf.
- ❌ Zentrierter Marketing-Hero mit generischer Headline. Die Startseite ist
  die Tabelle, kein „Build the Future".
- ❌ Drei gleiche Feature-Cards nebeneinander. Kennzahlen = `.statstrip`
  (eine Zeile mit Hairline-Trennern), nie Karten-Raster.
- ❌ Emoji als Icons, Icon-in-Pastellbox. Icons nur als inline-SVG,
  stroke 1.5, `currentColor`, sparsam.
- ❌ Scroll-Fade-Ins / Bewegung ohne Zweck. Animation NUR bei
  Zustandsänderung: Preis-Flash (`.flash-pos/.flash-neg`), Live-Puls,
  Aufklapp-Übergänge ≤150 ms.
- ❌ Buzzword-Copy („seamless", „revolutionary", Superlative). Microcopy ist
  **englisch** (Entscheidung 02.09.2026 — Colosseum-Judges, internationales
  Publikum), konkret, ehrlich: „Reference frozen (market closed)", „3 s ago",
  „no reference price". Zahlen/Daten en-US über `lib/fmt.ts` ($312.44,
  Sep 2, 2026). Routen englisch (`/account`, `/issuers`, `/methodology`).
  Code-Kommentare bleiben deutsch.
- ❌ Inter als einzige Schrift / Font-Defaults. Wir fahren Instrument Sans
  (UI) + JetBrains Mono (JEDE Zahl, tabular-nums — keine Ausnahme).
- ❌ Schatten-Stapel. Tiefe entsteht über Hairlines (`--line`) und
  Flächenstufen (`--bg0/1/2`), nicht über box-shadows.

## Farben — semantisch strikt

- `--violet*` = Marke + Interaktion (Links, aktive Chips, Buttons, Fokus).
  **NIE** für Datenrichtung oder Ampel.
- `--pos/--neg` = Richtung (Spread, Änderung). Grün/Rot nur für Daten.
- Ampel: `.ampel` mit `data-t="liquid|illiquid|issuer_only|dead"`.
- Serienfarben pro Emittent: `ISSUER_COLOR` in `lib/fmt.ts` (Chart, Legende,
  Tabelle konsistent). Referenzlinie: `REFERENCE_COLOR` (neutral).

## Bausteine (globals.css — benutzen, nicht neu erfinden)

`.panel` `.statstrip` `table.data` (+ `td.num` rechtsbündig mono) `.badge`
`.ampel` `.btn` `.btn-ghost` `.chip[data-active]` `.input` `.label` `.muted`
`.faint` `.live-dot[data-stale]` `.mono`

## Regeln

1. Zahlen IMMER `lib/fmt.ts` (fmtUsd, fmtBps + bpsClass, fmtAge …) —
   `null` wird „—", niemals 0.
2. Jeder Preis trägt seinen Alters-Badge (`fmtAge` aus `src_updated_at` bzw.
   Message-`ts`). Ehrlichkeit ist Feature Nr. 1.
3. Spread NIE ohne Ampel-/Liquiditätskontext daneben (Messung 3: −38 % auf
   einem 2-$-Pool ist kein Signal, sondern ein toter Preis).
4. Kategorien nie mischen: Spot / Leveraged / Pre-IPO sind getrennte
   Abschnitte; Leveraged immer mit Warnhinweis, Pre-IPO immer mit
   Rechtsstruktur-Gegenüberstellung.
8. Privy ist ein Dienst in einem eigenen React-Root (`lib/privy-service.ts`,
   `lib/privy-root.tsx`): Die Hauptseite importiert Privy NIE. Header-Zustand
   kommt vom Server (Identity-Token-Cookie); „Sign in" lädt den Root nach und
   öffnet das Modal über der aktuellen Seite (kein Remount). Nur `/account`
   mountet `PrivyProviders` im eigenen Baum. Neue Privy-Aktionen (Signieren)
   kommen als Methoden auf den Dienst, nie als Hooks in Seiten-Komponenten.
   Google-OAuth ist ein Voll-Redirect zurück auf die Startseite des Logins:
   der Sign-in-Button erkennt `privy_oauth_code` in der URL und schließt den
   Login über `completeSignIn()` ab (Befund 02.09.2026: sonst zweiter Klick).
5. Dichte vor Weißraum: Das Vorbild ist ein Trading-Terminal (Hyperliquid,
   Linear-Präzision), kein SaaS-Landing. Asymmetrie ist erwünscht.
6. Server Components per Default; `'use client'` nur für Chart, Live-Ticker,
   Filter-Interaktion. Daten in RSC direkt über `@ssc/shared`-Queries.
7. A11y: echte `<button>`/`<a>`, aria-labels an Icon-Buttons, Kontrast ≥ 4.5
   für Text (Ampelpunkte haben Textlabel daneben).
