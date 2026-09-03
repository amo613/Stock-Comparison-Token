//! Seeds, Skalen und Grenzwerte (PERP-CONCEPT Kapitel 1 §0 / §1).

pub const CONFIG_SEED: &[u8] = b"config";
pub const LP_VAULT_SEED: &[u8] = b"lp_vault";
pub const LIQUIDITY_VAULT_SEED: &[u8] = b"vault_liquidity";
pub const COLLATERAL_VAULT_SEED: &[u8] = b"vault_collateral";
pub const INSURANCE_VAULT_SEED: &[u8] = b"vault_insurance";
pub const FEE_VAULT_SEED: &[u8] = b"vault_fees";
pub const LP_POSITION_SEED: &[u8] = b"lp_position";
pub const MARKET_SEED: &[u8] = b"market";
pub const POSITION_SEED: &[u8] = b"position";

/// EINE Skala 1e6 für Preis, Größe und USDC (Kapitel-1-Entscheidung 1).
pub const PRICE_SCALE: u128 = 1_000_000;
pub const SIZE_SCALE: u128 = 1_000_000;
pub const BPS: u128 = 10_000;
/// Kumulativer Borrow-Index (Lending-Muster), §4.3.
pub const RATE_SCALE: u128 = 1_000_000_000_000;
/// BORROW_DENOM = 3600 s × 100 (Centi-bp) × 10^4 (bp) × 10^4 (Utilization-bp)
pub const BORROW_DENOM: u128 = 3_600 * 100 * 10_000 * 10_000;
/// Fee-Akkumulator je Anteil (E8) — dieselbe Präzision wie der Borrow-Index.
pub const FEE_ACC_SCALE: u128 = 1_000_000_000_000;

pub const SIDE_LONG: u8 = 1;
pub const SIDE_SHORT: u8 = 2;

pub const MARKET_TYPE_INDEX: u8 = 1;
pub const MARKET_TYPE_CONVERGENCE: u8 = 2;
pub const MARKET_TYPE_PRE_IPO: u8 = 3;

pub const STATUS_ACTIVE: u8 = 0;
pub const STATUS_REDUCE_ONLY: u8 = 1;
pub const STATUS_PAUSED: u8 = 2;
pub const STATUS_SETTLEMENT: u8 = 3;

/// Session vom Publisher: 0 RTH (voller Hebel), 1 außerhalb RTH (halber Hebel),
/// 2 Börse zu (E1: kein Trade, kein Close, keine Liquidation), 3 angehalten.
pub const SESSION_RTH: u8 = 0;
pub const SESSION_OFF_HOURS: u8 = 1;
pub const SESSION_CLOSED: u8 = 2;
pub const SESSION_HALTED: u8 = 3;

/// Erst-Deposit-Schwelle gegen First-Depositor-Inflation (§4.6).
pub const FIRST_DEPOSIT_MIN_USD: u64 = 100_000_000;
/// Grenzen für Admin-Parameter (create_market / init_lp_vault).
pub const MAX_FEE_BPS: u16 = 500;
pub const MAX_UTILIZATION_CAP_BPS: u16 = 9_000;
pub const MAX_LOCK_SECONDS: u32 = 30 * 24 * 3_600;
pub const MIN_MAINTENANCE_MARGIN_BPS: u16 = 100;
pub const MARGIN_GAP_MIN_BPS: u16 = 250;
pub const MAX_RESERVE_BPS: u16 = 50_000;
pub const MAX_OI_SHARE_BPS: u16 = 2_000;
pub const MIN_INDEX_AGE_SEC: u16 = 5;
pub const MAX_INDEX_AGE_SEC: u16 = 3_600;
/// Zeit-Skew-Schutz für publish_time (Kapitel 2 §1.2).
pub const MAX_PUBLISH_SKEW_SEC: i64 = 30;

/// Kapitel 3 Fees: Open-Fee-Floor 0,10 USDC (Spam-Untergrenze), Keeper-Bounty-Floor 1 USDC.
pub const OPEN_FEE_FLOOR_USD: u64 = 100_000;
pub const KEEPER_FLOOR_USD: u64 = 1_000_000;
/// Kapitel 3 Vorsichtsmodus: Insurance < 1 % TVL ⇒ OI-/Skew-Caps halbiert.
pub const CAUTION_INSURANCE_BPS: u128 = 100;
