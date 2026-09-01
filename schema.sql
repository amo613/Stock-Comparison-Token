-- =====================================================================
-- Vergleichsplattform für tokenisierte Aktien auf Solana — Schema v3
-- Ziel-DB: Neon Postgres 16 + timescaledb (Apache-2 Umfang)
--
-- Passend zu plan.md v3. Kernentscheidungen, die dieses Schema abbilden:
--   - KEIN Pool-Decoding, KEIN Geyser: Preise/Liquidität kommen von Jupiter
--     (inkl. RFQ-Liquidität, die in keinem Pool-Account steht)
--   - KEINE Tiers: Scheduling lebt als Due-Queue in Redis, nicht hier
--   - Multiplikator (Token-2022 Scaled UI) ist der wichtigste Wert:
--     f64 little-endian im Mint-Konto, plus geplanter Folgewert
--   - fairer Wert = Pyth-Kurs × Multiplikator; ohne gültige Referenz
--     wird KEIN Spread gespeichert (NULL, nie 0)
--
-- Neon: nur Apache-2-Timescale. Verfügbar: Hypertables, drop_chunks,
-- time_bucket, first, last. NICHT: Compression, Continuous Aggregates,
-- add_retention_policy. Rollups + Retention laufen als BullMQ-Jobs
-- (Abschnitte 7–8).
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- =====================================================================
-- 1. STAMMDATEN
-- =====================================================================

CREATE TABLE underlying (
    id              bigserial PRIMARY KEY,
    ticker          text        NOT NULL,           -- 'AAPL', 'SPCX'
    name            text        NOT NULL,
    isin            text,                           -- aus xStocks public API
    exchange        text,
    asset_class     text        NOT NULL DEFAULT 'equity',  -- equity | etf | index | commodity
    is_pre_ipo      boolean     NOT NULL DEFAULT false,

    -- Anzahl aktiver Emittenten mit Token auf dieses Underlying.
    -- Vom Discovery-Job gepflegt. >= 2 -> Vergleichsseite ("comparable").
    -- Gemessener Stand beim Start: 183 Underlyings mit >= 2.
    issuer_count    smallint    NOT NULL DEFAULT 0,

    -- Pyth. NULL = kein Referenzkurs für diesen Titel: Frontend zeigt das
    -- explizit, es wird KEIN Spread berechnet und NICHTS still ersetzt.
    pyth_feed_id    text,

    logo_url        text,
    is_active       boolean     NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (ticker, exchange)
);

CREATE INDEX underlying_ticker_trgm ON underlying USING gin (ticker gin_trgm_ops);
CREATE INDEX underlying_name_trgm   ON underlying USING gin (name gin_trgm_ops);
CREATE INDEX underlying_comparable  ON underlying (issuer_count) WHERE is_active;


-- Rechtsstruktur-Ebene: ~6 handgepflegte Zeilen. Jeder Token erbt per FK.
-- "Nicht 600 Recherchen, sondern sechs." Das ist der Risiko-Layer.
CREATE TABLE issuer (
    id                      bigserial PRIMARY KEY,
    slug                    text NOT NULL UNIQUE,   -- 'backed' | 'ondo' | 'backpack' | 'prestocks' | 'tessera' | 'shift'
    name                    text NOT NULL,
    legal_entity            text,                   -- 'Backed Assets (JE) Limited'
    domicile                text,                   -- 'Jersey', 'BM', 'US'
    instrument_type         text,                   -- 'Schuldverschreibung' | 'Tracker-Zertifikat' | 'Broker-Dealer-Verwahrung' | 'SPV-Anteil'
    collateral_type         text,                   -- '1:1, Ersatzsicherheiten zulässig' etc.
    custodian               text,

    -- Emittentenerkennung ohne API: Jupiter-Tag primär, dann Suffix/Name,
    -- verifiziert gegen diese Mint-Authorities.
    mint_authorities        text[],
    symbol_suffix           text,                   -- 'x' | 'on' | NULL

    redeemable              boolean,
    redeem_requires_kyc     boolean,
    redeem_min_size_usd     numeric(20,2),          -- xStocks: 5000
    mint_requires_kyc       boolean,

    -- Ist ein ausführbarer Primärmarktpreis öffentlich? Ondo: false
    -- (Key nur für bestimmte Geschäftskunden, Anfrage abgelehnt).
    -- Frontend zeigt dann "Zugang nicht öffentlich" statt einer Zahl.
    primary_price_public    boolean NOT NULL DEFAULT false,
    public_api_base         text,                   -- 'https://api.backed.fi/api/v2/public'

    proof_of_reserves_url   text,
    attestation_url         text,
    legal_docs_url          text,
    risk_notes              text,                   -- inkl. dokumentierter Vorfälle (PreStocks: SPV-Übertragungen von Firmen bestritten, Kurse -34–40%)
    reviewed_at             timestamptz,            -- Admin-Warnung nach 90 Tagen
    reviewed_by             text,
    created_at              timestamptz NOT NULL DEFAULT now()
);


CREATE TYPE tradability AS ENUM (
    'liquid',        -- Markt da: Liquidität, Trader, Tiefe über Schwellen
    'illiquid',      -- Preis > 0, aber Schwellen verfehlt
    'issuer_only',   -- kein Markt (usdPrice 0 / kein Pool), Emittent bietet Mint/Redeem
    'dead'           -- weder Markt noch Einlösung   (Beispiel gemessen: NBISx)
);

CREATE TYPE token_category AS ENUM (
    'spot',          -- Kernprodukt, vergleichbar
    'leveraged',     -- Shift 2x/3x Long/Short — NIE mit Spot vergleichen
    'pre_ipo'        -- eigene Vergleichsseite, Fokus Rechtsqualität
);

CREATE TABLE token (
    id                  bigserial PRIMARY KEY,
    mint                text        NOT NULL UNIQUE,
    underlying_id       bigint      REFERENCES underlying(id),
    issuer_id           bigint      NOT NULL REFERENCES issuer(id),
    symbol              text,                       -- 'AAPLx' | 'AAPLon' | 'TSL2L'
    name                text,
    decimals            smallint    NOT NULL,
    is_token_2022       boolean     NOT NULL DEFAULT false,
    jupiter_verified    boolean     NOT NULL DEFAULT false,   -- isVerified aus Tokens-API

    category            token_category NOT NULL DEFAULT 'spot',
    -- nur für category = 'leveraged':
    leverage_factor     smallint,                   -- 2, 3
    leverage_direction  text,                       -- 'long' | 'short'

    -- ------------------------------------------------------------------
    -- MULTIPLIKATOR — wichtigster Wert im Schema.
    -- Token-2022 ScaledUiAmount-Extension im MINT-Konto.
    -- Lesen: getAccountInfo. ACHTUNG: IEEE-754 f64, 8 Byte little-endian —
    -- als double dekodieren, NICHT als u64.
    -- Rechenregeln (plan.md 3.2):
    --   ui_amount        = roher_betrag * shares_multiplier
    --   skalierter_preis = roher_preis  / shares_multiplier
    --   fairer_wert      = pyth_kurs    * shares_multiplier
    -- Ohne Normalisierung entstehen Phantom-"Spreads" bis 28% (gemessen:
    -- MRNA xStocks vs. Ondo) — deshalb: kein Spread live, bevor der
    -- Woche-1-Normalisierungsbeweis bestanden ist.
    -- ------------------------------------------------------------------
    shares_multiplier       numeric(30,18) NOT NULL DEFAULT 1,
    shares_multiplier_at    timestamptz,
    -- geplanter Folgewert (Splits): gilt erst NACH pending_multiplier_at
    pending_multiplier      numeric(30,18),
    pending_multiplier_at   timestamptz,
    multiplier_source       text NOT NULL DEFAULT 'assumed_one',
        -- 'onchain_scaled_ui' | 'public_api' | 'assumed_one'

    -- Vom Discovery-Job gesetzt, mit Hysterese (3 Läufe rauf, 8 runter),
    -- damit die Ampel nicht flackert.
    tradability         tradability NOT NULL DEFAULT 'dead',
    tradability_since   timestamptz,
    pass_streak         smallint    NOT NULL DEFAULT 0,
    fail_streak         smallint    NOT NULL DEFAULT 0,

    -- Nur bestätigte Mappings erscheinen im Vergleich.
    mapping_confirmed   boolean     NOT NULL DEFAULT false,
    mapping_source      text,       -- 'jupiter_tag' | 'suffix' | 'name' | 'authority' | 'manual'

    first_seen_at       timestamptz NOT NULL DEFAULT now(),
    last_seen_at        timestamptz NOT NULL DEFAULT now(),
    is_active           boolean     NOT NULL DEFAULT true
);

CREATE INDEX token_underlying   ON token (underlying_id) WHERE is_active;
CREATE INDEX token_tradability  ON token (tradability)   WHERE is_active;
CREATE INDEX token_issuer       ON token (issuer_id)     WHERE is_active;
CREATE INDEX token_category     ON token (category)      WHERE is_active;


-- Historie des Multiplikators — ohne sie werden historische Charts falsch
-- skaliert. Quelle: Multiplikator-Job (Änderung erkannt) bzw. xStocks public.
CREATE TABLE shares_multiplier_history (
    token_id            bigint         NOT NULL REFERENCES token(id),
    changed_at          timestamptz    NOT NULL,
    shares_multiplier   numeric(30,18) NOT NULL,
    source              text,
    PRIMARY KEY (token_id, changed_at)
);


-- Zugangswege: AMM (Jupiter, sofort, ohne KYC, jede Größe) vs. Emittent
-- (KYC, Mindestgröße, teils gar nicht öffentlich). DIE Vergleichsachse.
CREATE TYPE route_kind AS ENUM ('amm', 'issuer_mint');

CREATE TABLE access_route (
    id              bigserial PRIMARY KEY,
    token_id        bigint     NOT NULL REFERENCES token(id),
    kind            route_kind NOT NULL,
    is_available    boolean    NOT NULL DEFAULT true,
    requires_kyc    boolean,
    min_size_usd    numeric(20,2),
    price_public    boolean    NOT NULL DEFAULT false,
    notes           text,
    UNIQUE (token_id, kind)
);


-- Pools nur als Anzeige-Info ("gehandelt auf Raydium, Meteora"), erkannt aus
-- Jupiter-Routen. KEINE Reserven, KEIN Decoding — Liquidität kommt aggregiert
-- von Jupiter und ist dort inkl. RFQ vollständiger als jeder eigene Index.
CREATE TABLE pool (
    id              bigserial PRIMARY KEY,
    address         text        NOT NULL UNIQUE,
    dex             text        NOT NULL,
    token_id        bigint      NOT NULL REFERENCES token(id),
    quote_symbol    text,
    first_seen_at   timestamptz NOT NULL DEFAULT now(),
    last_seen_at    timestamptz NOT NULL DEFAULT now(),
    is_active       boolean     NOT NULL DEFAULT true
);

CREATE INDEX pool_token ON pool (token_id) WHERE is_active;


-- =====================================================================
-- 2. ZEITREIHEN
-- =====================================================================

-- Referenz-Aktienkurs aus Pyth. is_stale steuert die gesamte Spread-Logik:
-- stale -> kein Spread, Chart grau. Pyth liefert außerhalb der Handelszeiten
-- nichts Aktuelles — das IST die Sitzungserkennung.
CREATE TABLE reference_price (
    ts              timestamptz   NOT NULL,
    underlying_id   bigint        NOT NULL REFERENCES underlying(id),
    source          text          NOT NULL DEFAULT 'pyth',
    price           numeric(20,8) NOT NULL,   -- Aktienkurs, NICHT Tokenpreis
    conf            numeric(20,8),
    publish_time    timestamptz,
    is_stale        boolean       NOT NULL DEFAULT false,
    PRIMARY KEY (underlying_id, source, ts)
);

SELECT create_hypertable('reference_price', 'ts', chunk_time_interval => interval '7 days');


-- Preisreihe je Token aus Sweep/Scheduler (Jupiter). ROHE Preise; Skalierung
-- erst bei der Anzeige mit dem damals gültigen Multiplikator.
-- block_id/src_updated_at = priceBlockId/updatedAt aus Jupiter, für den
-- Alters-Badge im Frontend.
CREATE TABLE price_point (
    ts              timestamptz   NOT NULL,
    token_id        bigint        NOT NULL REFERENCES token(id),
    price           numeric(20,8) NOT NULL,
    liquidity_usd   numeric(20,2),            -- Jupiters aggregierte Liquidität
    block_id        bigint,
    src_updated_at  timestamptz,
    source          text          NOT NULL DEFAULT 'jupiter',
    PRIMARY KEY (token_id, ts)
);

SELECT create_hypertable('price_point', 'ts', chunk_time_interval => interval '1 day');


-- Ausführbare Quotes (inkl. RFQ) für Token mit Viewern + Top ~25.
CREATE TABLE quote (
    ts                  timestamptz   NOT NULL,
    token_id            bigint        NOT NULL REFERENCES token(id),
    side                text          NOT NULL,   -- 'buy' | 'sell'
    size_usd            integer       NOT NULL,   -- 1000 | 10000 | 100000
    exec_price          numeric(20,8) NOT NULL,   -- roh
    price_impact_bps    integer,
    route               jsonb,
    PRIMARY KEY (token_id, side, size_usd, ts)
);

SELECT create_hypertable('quote', 'ts', chunk_time_interval => interval '1 day');


-- Öffentlich abrufbarer Emittentenpreis (nur primary_price_public = true,
-- d.h. xStocks). Für Ondo bleibt das leer — bewusst.
CREATE TABLE issuer_price (
    ts              timestamptz   NOT NULL,
    token_id        bigint        NOT NULL REFERENCES token(id),
    price           numeric(20,8) NOT NULL,
    source          text          NOT NULL,   -- 'xstocks_public'
    is_halted       boolean       NOT NULL DEFAULT false,
    PRIMARY KEY (token_id, source, ts)
);

SELECT create_hypertable('issuer_price', 'ts', chunk_time_interval => interval '7 days');


-- Kennzahlen je Discovery-Lauf. Grundlage der Ampel-Einstufung.
CREATE TABLE token_metrics (
    ts                  timestamptz NOT NULL,
    token_id            bigint      NOT NULL REFERENCES token(id),
    liquidity_usd       numeric(20,2),   -- aus Jupiter, NICHT aus Pool-Reserven
    volume_24h_usd      numeric(20,2),
    traders_24h         integer,         -- stats-Blöcke aus dem Sweep
    holder_count        integer,
    pool_count          smallint,
    depth_1k_bps        integer,
    depth_10k_bps       integer,
    depth_100k_bps      integer,
    spread_vs_fair_bps  integer,         -- NULL wenn Referenz stale/fehlt
    PRIMARY KEY (token_id, ts)
);

SELECT create_hypertable('token_metrics', 'ts', chunk_time_interval => interval '7 days');


-- Denormalisierter Ist-Zustand, eine Zeile je Token. Alle Listen-/Such-/
-- Übersichtsabfragen lesen NUR hier.
CREATE TABLE token_latest (
    token_id            bigint PRIMARY KEY REFERENCES token(id),
    updated_at          timestamptz NOT NULL DEFAULT now(),

    price               numeric(20,8),   -- roh
    price_scaled        numeric(20,8),   -- roh / multiplikator — die Anzeigezahl
    ref_price           numeric(20,8),
    ref_is_stale        boolean,
    fair_value          numeric(20,8),   -- ref_price * multiplikator
    spread_vs_fair_bps  integer,         -- NULL wenn stale/kein Feed

    issuer_price        numeric(20,8),   -- nur wo öffentlich
    liquidity_usd       numeric(20,2),
    volume_24h_usd      numeric(20,2),
    traders_24h         integer,
    holder_count        integer,
    exec_price_1k       numeric(20,8),
    exec_price_10k      numeric(20,8),
    exec_price_100k     numeric(20,8),
    depth_1k_bps        integer,
    price_block_id      bigint,
    src_updated_at      timestamptz,     -- für den Alters-Badge
    change_24h_pct      numeric(10,4)
);


-- =====================================================================
-- 3. DISCOVERY (alle 3 Stunden)
-- =====================================================================

CREATE TABLE discovery_run (
    id                  bigserial PRIMARY KEY,
    started_at          timestamptz NOT NULL DEFAULT now(),
    finished_at         timestamptz,
    source              text        NOT NULL,   -- 'jupiter_tag' | 'xstocks_public' | 'authority_scan'
    candidates_seen     integer     NOT NULL DEFAULT 0,
    new_tokens          integer     NOT NULL DEFAULT 0,
    status_changes      integer     NOT NULL DEFAULT 0,
    error               text
);


-- Nicht zugeordnete Mints. NIE wegwerfen: verhindert Doppelprüfung alle 3h
-- und füllt die Admin-Sichtungsliste ("Symbol sieht nach Aktie aus, kein
-- Underlying-Match").
CREATE TABLE discovery_candidate (
    mint            text PRIMARY KEY,
    first_seen_at   timestamptz NOT NULL DEFAULT now(),
    last_checked_at timestamptz NOT NULL DEFAULT now(),
    check_count     integer     NOT NULL DEFAULT 1,
    status          text        NOT NULL DEFAULT 'pending_review',
    reject_reason   text,       -- 'not_equity' | 'no_underlying_match' | 'unknown_issuer'
    guessed_ticker  text,
    guessed_issuer  text,
    raw             jsonb
);

CREATE INDEX candidate_status ON discovery_candidate (status, last_checked_at);


-- =====================================================================
-- 4. KONFIGURATION — ohne Deploy änderbar. Die Werte werden in den ersten
-- Wochen mehrfach angepasst; niemand weiß heute, wo "liquide genug" liegt.
-- Scheduling-Zustand (Due-Queue) lebt in Redis, NICHT hier — flüchtig und
-- nach Neustart aus dem nächsten Basis-Sweep rekonstruierbar.
-- =====================================================================

CREATE TABLE config (
    key         text    PRIMARY KEY,
    value       numeric NOT NULL,
    description text
);

INSERT INTO config (key, value, description) VALUES
    -- Ampel-Schwellen
    ('min_liquidity_usd',      25000, 'Jupiter-liquidity-Minimum für liquid'),
    ('min_traders_24h',           10, 'Unique Trader 24h für liquid'),
    ('max_impact_10k_bps',       150, 'Max. Slippage bei 10k für liquid'),
    ('promote_after_runs',         3, 'Ampel-Aufstieg nach N Läufen (~9h)'),
    ('demote_after_runs',          8, 'Ampel-Abstieg nach N Läufen (24h)'),
    -- Referenz
    ('stale_ref_max_age_min',     15, 'Pyth älter als N Minuten -> stale'),
    ('max_conf_ratio_bps',       100, 'conf/price über N bps -> unsicher markieren'),
    -- Preis-Pipeline
    ('sweep_interval_s',          30, 'Basis-Sweep über den Tag-Endpunkt'),
    ('sched_rps_budget_x100',     70, 'Scheduler-Budget in RPS*100 (0,70 RPS)'),
    ('sched_batch_size',          50, 'Mints pro /price/v3-Call'),
    ('sched_base_interval_ms', 60000, 'Basis-Intervall der Score-Formel'),
    ('sched_min_interval_ms',   2000, 'Untergrenze für heiße Token'),
    ('viewer_factor',             10, 'Score-Faktor bei aktiven Viewern'),
    ('viewer_decay_s',            60, 'Abklingzeit nach letztem Viewer'),
    ('volatility_trigger_bps',    30, 'Preisbewegung seit letztem Poll -> hochstufen'),
    -- Quotes
    ('quote_interval_s',          15, 'Quote-Refresh für Viewer- und Top-Token'),
    ('quote_top_n',               25, 'Top-N nach Aktivität mit Dauer-Quotes'),
    -- Multiplikator
    ('mult_hot_interval_min',     15, 'Multiplikator-Poll für Viewer/Top-Token'),
    -- Handel
    ('jupiter_fee_bps',            0, 'Integrator-Gebühr. BLEIBT 0 bis Messung Woche 6.');


-- =====================================================================
-- 5. ROLLUPS — normale Hypertables, befüllt vom rollup-Job (keine
-- Continuous Aggregates auf Neon). Rohe Preise; Skalierung bei Anzeige.
-- =====================================================================

CREATE TABLE price_ohlc_1m (
    bucket      timestamptz   NOT NULL,
    token_id    bigint        NOT NULL REFERENCES token(id),
    open        numeric(20,8) NOT NULL,
    high        numeric(20,8) NOT NULL,
    low         numeric(20,8) NOT NULL,
    close       numeric(20,8) NOT NULL,
    PRIMARY KEY (token_id, bucket)
);

SELECT create_hypertable('price_ohlc_1m', 'bucket', chunk_time_interval => interval '7 days');

CREATE TABLE price_ohlc_1h (
    bucket      timestamptz   NOT NULL,
    token_id    bigint        NOT NULL REFERENCES token(id),
    open        numeric(20,8) NOT NULL,
    high        numeric(20,8) NOT NULL,
    low         numeric(20,8) NOT NULL,
    close       numeric(20,8) NOT NULL,
    PRIMARY KEY (token_id, bucket)
);

SELECT create_hypertable('price_ohlc_1h', 'bucket', chunk_time_interval => interval '30 days');

-- Rollup-Muster (idempotent, jede Minute fürs letzte Fenster):
--
--   INSERT INTO price_ohlc_1m (bucket, token_id, open, high, low, close)
--   SELECT time_bucket('1 minute', ts), token_id,
--          first(price, ts), max(price), min(price), last(price, ts)
--   FROM price_point
--   WHERE ts >= $1 AND ts < $2
--   GROUP BY 1, 2
--   ON CONFLICT (token_id, bucket) DO UPDATE
--     SET high  = GREATEST(price_ohlc_1m.high, EXCLUDED.high),
--         low   = LEAST(price_ohlc_1m.low,  EXCLUDED.low),
--         close = EXCLUDED.close;
--
-- Retention (täglicher Job, kein add_retention_policy auf Neon):
--   SELECT drop_chunks('price_point',   INTERVAL '14 days');
--   SELECT drop_chunks('quote',         INTERVAL '30 days');
--   SELECT drop_chunks('price_ohlc_1m', INTERVAL '90 days');
-- Dauerhaft: price_ohlc_1h, reference_price, issuer_price, token_metrics,
-- shares_multiplier_history.


-- =====================================================================
-- 6. NUTZER (minimal, nicht-verwahrend)
-- =====================================================================

CREATE TABLE watchlist (
    id              bigserial PRIMARY KEY,
    wallet          text        NOT NULL,
    underlying_id   bigint      NOT NULL REFERENCES underlying(id),
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (wallet, underlying_id)
);

CREATE TABLE alert (
    id              bigserial PRIMARY KEY,
    wallet          text        NOT NULL,
    token_id        bigint      NOT NULL REFERENCES token(id),
    kind            text        NOT NULL,   -- 'spread_above' | 'price_below' | 'became_liquid'
    threshold_value numeric(20,8),
    channel         text        NOT NULL DEFAULT 'email',
    destination     text,
    is_active       boolean     NOT NULL DEFAULT true,
    last_fired_at   timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX alert_active ON alert (token_id) WHERE is_active;


CREATE TABLE swap_log (
    id              bigserial PRIMARY KEY,
    ts              timestamptz NOT NULL DEFAULT now(),
    signature       text UNIQUE,
    wallet          text,
    token_id        bigint REFERENCES token(id),
    side            text,
    size_usd        numeric(20,2),
    exec_price      numeric(20,8),
    fee_bps         integer,
    status          text NOT NULL DEFAULT 'submitted'  -- submitted | confirmed | failed
);
