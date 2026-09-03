// Drizzle-Schema — Quelle für drizzle-kit-Migrationen. Abbildung von
// schema.sql v3 (Referenzdokument im Repo-Root). Was Drizzle nicht kennt
// (Extensions, Hypertables, trgm-Indizes, config-Seed), liegt in der
// Custom-Migration drizzle/0001_timescale.sql.
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const tradabilityEnum = pgEnum('tradability', [
  'liquid', // Markt da: Liquidität, Trader, Tiefe über Schwellen
  'illiquid', // Preis > 0, aber Schwellen verfehlt
  'issuer_only', // kein Markt, Emittent bietet Mint/Redeem
  'dead', // weder Markt noch Einlösung (gemessen: NBISx)
]);

export const tokenCategoryEnum = pgEnum('token_category', [
  'spot', // Kernprodukt, vergleichbar
  'leveraged', // Shift 2x/3x — NIE mit Spot vergleichen
  'pre_ipo', // eigene Vergleichsseite, Fokus Rechtsqualität
]);

export const routeKindEnum = pgEnum('route_kind', ['amm', 'issuer_mint']);

// ---------------------------------------------------------------------------
// 1. Stammdaten
// ---------------------------------------------------------------------------

export const underlying = pgTable(
  'underlying',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ticker: text('ticker').notNull(),
    name: text('name').notNull(),
    isin: text('isin'),
    exchange: text('exchange'),
    assetClass: text('asset_class').notNull().default('equity'),
    isPreIpo: boolean('is_pre_ipo').notNull().default(false),
    // Vom Discovery-Job gepflegt; >= 2 -> Vergleichsseite ("comparable").
    issuerCount: smallint('issuer_count').notNull().default(0),
    // NULL = kein Referenzkurs: KEIN Spread, nichts still ersetzen.
    pythFeedId: text('pyth_feed_id'),
    logoUrl: text('logo_url'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('underlying_ticker_exchange').on(t.ticker, t.exchange),
    index('underlying_comparable').on(t.issuerCount).where(sql`${t.isActive}`),
    // trgm-Indizes auf ticker/name: drizzle/0001_timescale.sql
  ],
);

export const issuer = pgTable('issuer', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  slug: text('slug').notNull().unique(), // 'backed'|'ondo'|'backpack'|'prestocks'|'tessera'|'shift'
  name: text('name').notNull(),
  legalEntity: text('legal_entity'),
  domicile: text('domicile'),
  instrumentType: text('instrument_type'),
  collateralType: text('collateral_type'),
  custodian: text('custodian'),
  mintAuthorities: text('mint_authorities').array(),
  symbolSuffix: text('symbol_suffix'), // 'x' | 'on' | NULL
  redeemable: boolean('redeemable'),
  redeemRequiresKyc: boolean('redeem_requires_kyc'),
  redeemMinSizeUsd: numeric('redeem_min_size_usd', { precision: 20, scale: 2 }),
  mintRequiresKyc: boolean('mint_requires_kyc'),
  // Ondo: false — Frontend zeigt "Zugang nicht öffentlich" statt einer Zahl.
  primaryPricePublic: boolean('primary_price_public').notNull().default(false),
  publicApiBase: text('public_api_base'),
  proofOfReservesUrl: text('proof_of_reserves_url'),
  attestationUrl: text('attestation_url'),
  legalDocsUrl: text('legal_docs_url'),
  riskNotes: text('risk_notes'),
  reviewedAt: ts('reviewed_at'), // Admin-Warnung nach 90 Tagen
  reviewedBy: text('reviewed_by'),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const token = pgTable(
  'token',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    mint: text('mint').notNull().unique(),
    underlyingId: bigint('underlying_id', { mode: 'number' }).references(() => underlying.id),
    issuerId: bigint('issuer_id', { mode: 'number' })
      .notNull()
      .references(() => issuer.id),
    symbol: text('symbol'),
    name: text('name'),
    decimals: smallint('decimals').notNull(),
    isToken2022: boolean('is_token_2022').notNull().default(false),
    jupiterVerified: boolean('jupiter_verified').notNull().default(false),
    category: tokenCategoryEnum('category').notNull().default('spot'),
    leverageFactor: smallint('leverage_factor'),
    leverageDirection: text('leverage_direction'), // 'long' | 'short'
    // MULTIPLIKATOR — wichtigster Wert (f64 LE aus dem Mint, plan.md §3.1)
    sharesMultiplier: numeric('shares_multiplier', { precision: 30, scale: 18 })
      .notNull()
      .default('1'),
    sharesMultiplierAt: ts('shares_multiplier_at'),
    pendingMultiplier: numeric('pending_multiplier', { precision: 30, scale: 18 }),
    pendingMultiplierAt: ts('pending_multiplier_at'),
    multiplierSource: text('multiplier_source').notNull().default('assumed_one'),
    // Ampel mit Hysterese (3 Läufe rauf, 8 runter)
    tradability: tradabilityEnum('tradability').notNull().default('dead'),
    tradabilitySince: ts('tradability_since'),
    passStreak: smallint('pass_streak').notNull().default(0),
    failStreak: smallint('fail_streak').notNull().default(0),
    mappingConfirmed: boolean('mapping_confirmed').notNull().default(false),
    mappingSource: text('mapping_source'), // 'jupiter_tag'|'suffix'|'name'|'authority'|'manual'
    firstSeenAt: ts('first_seen_at').notNull().defaultNow(),
    lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
    isActive: boolean('is_active').notNull().default(true),
  },
  (t) => [
    index('token_underlying').on(t.underlyingId).where(sql`${t.isActive}`),
    index('token_tradability').on(t.tradability).where(sql`${t.isActive}`),
    index('token_issuer').on(t.issuerId).where(sql`${t.isActive}`),
    index('token_category').on(t.category).where(sql`${t.isActive}`),
  ],
);

export const sharesMultiplierHistory = pgTable(
  'shares_multiplier_history',
  {
    tokenId: bigint('token_id', { mode: 'number' })
      .notNull()
      .references(() => token.id),
    changedAt: ts('changed_at').notNull(),
    sharesMultiplier: numeric('shares_multiplier', { precision: 30, scale: 18 }).notNull(),
    source: text('source'),
  },
  (t) => [primaryKey({ columns: [t.tokenId, t.changedAt] })],
);

export const accessRoute = pgTable(
  'access_route',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    tokenId: bigint('token_id', { mode: 'number' })
      .notNull()
      .references(() => token.id),
    kind: routeKindEnum('kind').notNull(),
    isAvailable: boolean('is_available').notNull().default(true),
    requiresKyc: boolean('requires_kyc'),
    minSizeUsd: numeric('min_size_usd', { precision: 20, scale: 2 }),
    pricePublic: boolean('price_public').notNull().default(false),
    notes: text('notes'),
  },
  (t) => [unique('access_route_token_kind').on(t.tokenId, t.kind)],
);

export const pool = pgTable(
  'pool',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    address: text('address').notNull().unique(),
    dex: text('dex').notNull(),
    tokenId: bigint('token_id', { mode: 'number' })
      .notNull()
      .references(() => token.id),
    quoteSymbol: text('quote_symbol'),
    firstSeenAt: ts('first_seen_at').notNull().defaultNow(),
    lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
    isActive: boolean('is_active').notNull().default(true),
  },
  (t) => [index('pool_token').on(t.tokenId).where(sql`${t.isActive}`)],
);

// ---------------------------------------------------------------------------
// 2. Zeitreihen (Hypertables — create_hypertable in 0001_timescale.sql)
// ---------------------------------------------------------------------------

export const referencePrice = pgTable(
  'reference_price',
  {
    ts: ts('ts').notNull(),
    underlyingId: bigint('underlying_id', { mode: 'number' })
      .notNull()
      .references(() => underlying.id),
    source: text('source').notNull().default('pyth'),
    price: numeric('price', { precision: 20, scale: 8 }).notNull(), // Aktienkurs, NICHT Tokenpreis
    conf: numeric('conf', { precision: 20, scale: 8 }),
    publishTime: ts('publish_time'),
    isStale: boolean('is_stale').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.underlyingId, t.source, t.ts] })],
);

export const pricePoint = pgTable(
  'price_point',
  {
    ts: ts('ts').notNull(),
    tokenId: bigint('token_id', { mode: 'number' })
      .notNull()
      .references(() => token.id),
    price: numeric('price', { precision: 20, scale: 8 }).notNull(), // ROH
    liquidityUsd: numeric('liquidity_usd', { precision: 20, scale: 2 }),
    blockId: bigint('block_id', { mode: 'number' }),
    srcUpdatedAt: ts('src_updated_at'),
    source: text('source').notNull().default('jupiter'),
  },
  (t) => [primaryKey({ columns: [t.tokenId, t.ts] })],
);

export const quote = pgTable(
  'quote',
  {
    ts: ts('ts').notNull(),
    tokenId: bigint('token_id', { mode: 'number' })
      .notNull()
      .references(() => token.id),
    side: text('side').notNull(), // 'buy' | 'sell'
    sizeUsd: integer('size_usd').notNull(), // 1000 | 10000 | 100000
    execPrice: numeric('exec_price', { precision: 20, scale: 8 }).notNull(), // roh
    priceImpactBps: integer('price_impact_bps'),
    route: jsonb('route'),
  },
  (t) => [primaryKey({ columns: [t.tokenId, t.side, t.sizeUsd, t.ts] })],
);

export const issuerPrice = pgTable(
  'issuer_price',
  {
    ts: ts('ts').notNull(),
    tokenId: bigint('token_id', { mode: 'number' })
      .notNull()
      .references(() => token.id),
    price: numeric('price', { precision: 20, scale: 8 }).notNull(),
    source: text('source').notNull(), // 'xstocks_public'
    isHalted: boolean('is_halted').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.tokenId, t.source, t.ts] })],
);

export const tokenMetrics = pgTable(
  'token_metrics',
  {
    ts: ts('ts').notNull(),
    tokenId: bigint('token_id', { mode: 'number' })
      .notNull()
      .references(() => token.id),
    liquidityUsd: numeric('liquidity_usd', { precision: 20, scale: 2 }),
    volume24hUsd: numeric('volume_24h_usd', { precision: 20, scale: 2 }),
    traders24h: integer('traders_24h'),
    holderCount: integer('holder_count'),
    poolCount: smallint('pool_count'),
    depth1kBps: integer('depth_1k_bps'),
    depth10kBps: integer('depth_10k_bps'),
    depth100kBps: integer('depth_100k_bps'),
    spreadVsFairBps: integer('spread_vs_fair_bps'), // NULL wenn Referenz stale/fehlt
  },
  (t) => [primaryKey({ columns: [t.tokenId, t.ts] })],
);

/** Denormalisierter Ist-Zustand — alle Listen-/Suchabfragen lesen NUR hier. */
export const tokenLatest = pgTable('token_latest', {
  tokenId: bigint('token_id', { mode: 'number' })
    .primaryKey()
    .references(() => token.id),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  price: numeric('price', { precision: 20, scale: 8 }), // roh
  priceScaled: numeric('price_scaled', { precision: 20, scale: 8 }), // Anzeigezahl
  refPrice: numeric('ref_price', { precision: 20, scale: 8 }),
  refIsStale: boolean('ref_is_stale'),
  fairValue: numeric('fair_value', { precision: 20, scale: 8 }),
  spreadVsFairBps: integer('spread_vs_fair_bps'), // NULL wenn stale/kein Feed
  issuerPrice: numeric('issuer_price', { precision: 20, scale: 8 }),
  liquidityUsd: numeric('liquidity_usd', { precision: 20, scale: 2 }),
  volume24hUsd: numeric('volume_24h_usd', { precision: 20, scale: 2 }),
  traders24h: integer('traders_24h'),
  holderCount: integer('holder_count'),
  execPrice1k: numeric('exec_price_1k', { precision: 20, scale: 8 }),
  execPrice10k: numeric('exec_price_10k', { precision: 20, scale: 8 }),
  execPrice100k: numeric('exec_price_100k', { precision: 20, scale: 8 }),
  depth1kBps: integer('depth_1k_bps'),
  priceBlockId: bigint('price_block_id', { mode: 'number' }),
  srcUpdatedAt: ts('src_updated_at'), // Alters-Badge
  change24hPct: numeric('change_24h_pct', { precision: 10, scale: 4 }),
});

// ---------------------------------------------------------------------------
// 3. Discovery
// ---------------------------------------------------------------------------

export const discoveryRun = pgTable('discovery_run', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  startedAt: ts('started_at').notNull().defaultNow(),
  finishedAt: ts('finished_at'),
  source: text('source').notNull(), // 'jupiter_tag' | 'xstocks_public' | 'authority_scan'
  candidatesSeen: integer('candidates_seen').notNull().default(0),
  newTokens: integer('new_tokens').notNull().default(0),
  statusChanges: integer('status_changes').notNull().default(0),
  error: text('error'),
});

/** Nicht zugeordnete Mints — NIE wegwerfen (Admin-Sichtung). */
export const discoveryCandidate = pgTable(
  'discovery_candidate',
  {
    mint: text('mint').primaryKey(),
    firstSeenAt: ts('first_seen_at').notNull().defaultNow(),
    lastCheckedAt: ts('last_checked_at').notNull().defaultNow(),
    checkCount: integer('check_count').notNull().default(1),
    status: text('status').notNull().default('pending_review'),
    rejectReason: text('reject_reason'), // 'not_equity'|'no_underlying_match'|'unknown_issuer'
    guessedTicker: text('guessed_ticker'),
    guessedIssuer: text('guessed_issuer'),
    raw: jsonb('raw'),
  },
  (t) => [index('candidate_status').on(t.status, t.lastCheckedAt)],
);

// ---------------------------------------------------------------------------
// 4. Konfiguration (Seed-Werte in 0001_timescale.sql, ohne Deploy änderbar)
// ---------------------------------------------------------------------------

export const config = pgTable('config', {
  key: text('key').primaryKey(),
  value: numeric('value').notNull(),
  description: text('description'),
});

// ---------------------------------------------------------------------------
// 5. Rollups (normale Hypertables, befüllt vom rollup-Job)
// ---------------------------------------------------------------------------

const ohlcColumns = {
  bucket: ts('bucket').notNull(),
  tokenId: bigint('token_id', { mode: 'number' })
    .notNull()
    .references(() => token.id),
  open: numeric('open', { precision: 20, scale: 8 }).notNull(),
  high: numeric('high', { precision: 20, scale: 8 }).notNull(),
  low: numeric('low', { precision: 20, scale: 8 }).notNull(),
  close: numeric('close', { precision: 20, scale: 8 }).notNull(),
};

export const priceOhlc1m = pgTable('price_ohlc_1m', ohlcColumns, (t) => [
  primaryKey({ columns: [t.tokenId, t.bucket] }),
]);

export const priceOhlc1h = pgTable('price_ohlc_1h', ohlcColumns, (t) => [
  primaryKey({ columns: [t.tokenId, t.bucket] }),
]);

// ---------------------------------------------------------------------------
// 6. Nutzer (minimal, nicht-verwahrend)
// ---------------------------------------------------------------------------

export const watchlist = pgTable(
  'watchlist',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    wallet: text('wallet').notNull(),
    underlyingId: bigint('underlying_id', { mode: 'number' })
      .notNull()
      .references(() => underlying.id),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [unique('watchlist_wallet_underlying').on(t.wallet, t.underlyingId)],
);

export const alert = pgTable(
  'alert',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    wallet: text('wallet').notNull(),
    tokenId: bigint('token_id', { mode: 'number' })
      .notNull()
      .references(() => token.id),
    kind: text('kind').notNull(), // 'spread_above' | 'price_below' | 'became_liquid'
    thresholdValue: numeric('threshold_value', { precision: 20, scale: 8 }),
    channel: text('channel').notNull().default('email'),
    destination: text('destination'),
    isActive: boolean('is_active').notNull().default(true),
    lastFiredAt: ts('last_fired_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('alert_active').on(t.tokenId).where(sql`${t.isActive}`)],
);

// ---------------------------------------------------------------------------
// 7. PERPS (PERP-CONCEPT.md) — V1: Off-Chain-Index-Engine. Die Tabellen sind
// Indexer-Cache/Historie; Source of Truth wird ab H1 das Anchor-Programm.
// ---------------------------------------------------------------------------

export const perpMarketTypeEnum = pgEnum('perp_market_type', [
  'index', // M1: Index-Perp auf Underlying (Aktie/Metall) — Index = Referenzrate (TR-bereinigt)
  'convergence', // M2: Abweichung Wrapper↔fair als Offset-Index 10000+bp
  'pre_ipo', // M3: liquiditätsgewichteter Wrapper-Composite
]);

export const perpMarketStatusEnum = pgEnum('perp_market_status', [
  'active',
  'reduce_only',
  'paused',
  'settlement',
]);

export const perpMarket = pgTable('perp_market', {
  id: smallint('id').primaryKey(), // = on-chain market_id (u16)
  symbol: text('symbol').notNull().unique(), // 'TSLA' | 'CV-TSLAX' | 'SPCX'
  marketType: perpMarketTypeEnum('market_type').notNull(),
  underlyingId: bigint('underlying_id', { mode: 'number' })
    .notNull()
    .references(() => underlying.id),
  // M2: der Wrapper, dessen Abweichung gehandelt wird; M1/M3: NULL
  tokenId: bigint('token_id', { mode: 'number' }).references(() => token.id),
  status: perpMarketStatusEnum('status').notNull().default('active'),
  // Eröffnungs-Caps in Zehntel-x (50 = 5x, 20 = 2x); Anzeige + Publisher-Regel
  maxLeverageOpenX10: smallint('max_leverage_open_x10').notNull().default(50),
  maxLeverageClosedX10: smallint('max_leverage_closed_x10').notNull().default(20),
  createdAt: ts('created_at').notNull().defaultNow(),
});

/** Jeder Index-Tick samt Eingangsdaten — öffentlich herleitbar (P6). Hypertable. */
export const perpIndexPoint = pgTable(
  'perp_index_point',
  {
    ts: ts('ts').notNull(),
    marketId: smallint('market_id')
      .notNull()
      .references(() => perpMarket.id),
    // M1/M3: USD je Einheit; M2: Offset-Index (10000 + spread_bp)
    index: numeric('index', { precision: 20, scale: 6 }).notNull(),
    conf: numeric('conf', { precision: 20, scale: 6 }), // Band/Unsicherheit, gleiche Einheit
    phase: text('phase').notNull(), // 'open' | 'closed' | 'halted'
    quality: smallint('quality').notNull().default(0), // Bitflags: 1 fair_stale, 2 ampel_degraded, 4 wide_conf, 8 clamped
    leverageMaxX10: smallint('leverage_max_x10').notNull(),
    inputs: jsonb('inputs'), // Eingangsdaten des Ticks (Quellen, Rohwerte, Zwischenschritte)
  },
  (t) => [primaryKey({ columns: [t.marketId, t.ts] })],
);

/**
 * Ausführungen aus Programm-Events (PERP-CONCEPT A.4 Historie, B.2 „perp_fill
 * schreiben"): nach der Bestätigung aus den Tx-Logs dekodiert (Web nach jeder
 * Nutzer-Tx, Keeper nach Liquidationen). Je (signature, event_index) genau einmal.
 */
export const perpFill = pgTable(
  'perp_fill',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    signature: text('signature').notNull(),
    eventIndex: smallint('event_index').notNull(),
    ts: ts('ts').notNull(), // Chain-Zeit aus dem Event
    marketId: smallint('market_id')
      .notNull()
      .references(() => perpMarket.id),
    owner: text('owner').notNull(),
    side: smallint('side').notNull(), // 1 long, 2 short
    kind: text('kind').notNull(), // 'open' | 'close' | 'liquidate' | 'settle'
    sizeUnits: numeric('size_units', { precision: 20, scale: 6 }).notNull(),
    // Exec-/Index-/Settlement-Preis in USD je Einheit (M2: Offset-Index 10000 + bp)
    price: numeric('price', { precision: 20, scale: 6 }).notNull(),
    feeUsd: numeric('fee_usd', { precision: 20, scale: 6 }).notNull(), // Open-/Close-Fee bzw. Liquidations-Penalty, 0 im Settlement
    pnlUsd: numeric('pnl_usd', { precision: 20, scale: 6 }), // null bei open
    payoutUsd: numeric('payout_usd', { precision: 20, scale: 6 }), // null bei open
  },
  (t) => [
    unique('perp_fill_signature_event').on(t.signature, t.eventIndex),
    index('perp_fill_owner_ts').on(t.owner, t.ts),
    index('perp_fill_market_ts').on(t.marketId, t.ts),
  ],
);

/** Vault-Zeitreihe (PERP-CONCEPT A.5 NAV-Chart, 7d-APR): alle 5 min vom Worker aus dem LpVault-Konto. */
export const perpVaultSnapshot = pgTable('perp_vault_snapshot', {
  ts: ts('ts').primaryKey(),
  navUsd: numeric('nav_usd', { precision: 20, scale: 6 }).notNull(),
  sharePrice: numeric('share_price', { precision: 20, scale: 6 }).notNull(),
  ownedUsd: numeric('owned_usd', { precision: 20, scale: 6 }).notNull(),
  lockedUsd: numeric('locked_usd', { precision: 20, scale: 6 }).notNull(),
  tradersPnlUsd: numeric('traders_pnl_usd', { precision: 20, scale: 6 }).notNull(),
  feePoolUsd: numeric('fee_pool_usd', { precision: 20, scale: 6 }).notNull(),
  insuranceUsd: numeric('insurance_usd', { precision: 20, scale: 6 }).notNull(),
  totalShares: numeric('total_shares', { precision: 20, scale: 6 }).notNull(),
  // E8-Akkumulator „Fees je Anteil" × 1e12 (nie dekrementiert) — LP-Fee-Ertrag je Fenster = Δ × Anteile
  accFeePerShare: numeric('acc_fee_per_share', { precision: 40, scale: 0 }).notNull(),
  cumFeesUsd: numeric('cum_fees_usd', { precision: 20, scale: 6 }).notNull(),
  cumBorrowFeesUsd: numeric('cum_borrow_fees_usd', { precision: 20, scale: 6 }).notNull(),
  utilizationBps: integer('utilization_bps').notNull(),
});

/**
 * Devnet-Faucet (PERP-CONCEPT E4/E5): jede Anfrage eine Zeile — Rate-Limit
 * (USDC je Wallet/IP und Tag) und der einmalige SOL-Grant je Wallet werden
 * aus dieser Historie entschieden; der Worker führt aus und trägt Signatur/Status ein.
 */
export const faucetRequest = pgTable(
  'faucet_request',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ts: ts('ts').notNull().defaultNow(),
    wallet: text('wallet').notNull(),
    ipHash: text('ip_hash'),
    kind: text('kind').notNull(), // 'usdc' | 'sol'
    amount: numeric('amount', { precision: 20, scale: 9 }).notNull(), // USDC bzw. SOL, human-readable
    status: text('status').notNull().default('queued'), // queued | confirmed | failed
    // signature + sent_at werden VOR dem Senden gesetzt: ein Retry prüft erst den
    // Chain-Status, statt blind erneut zu zahlen (Idempotenz je Zeile).
    signature: text('signature'),
    sentAt: ts('sent_at'),
    error: text('error'),
    doneAt: ts('done_at'),
  },
  (t) => [index('faucet_wallet_ts').on(t.wallet, t.ts), index('faucet_ip_ts').on(t.ipHash, t.ts)],
);

export const swapLog = pgTable('swap_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  ts: ts('ts').notNull().defaultNow(),
  signature: text('signature').unique(),
  wallet: text('wallet'),
  tokenId: bigint('token_id', { mode: 'number' }).references(() => token.id),
  side: text('side'),
  sizeUsd: numeric('size_usd', { precision: 20, scale: 2 }),
  execPrice: numeric('exec_price', { precision: 20, scale: 8 }),
  feeBps: integer('fee_bps'),
  status: text('status').notNull().default('submitted'), // submitted | confirmed | failed
});
