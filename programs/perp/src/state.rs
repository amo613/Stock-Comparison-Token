//! Accounts (PERP-CONCEPT Kapitel 1 §1, geändert durch E7–E9 und K3).
//! Manuelle LEN-Blöcke mit Byte-Kommentar je Feld; Padding für spätere Felder
//! (Erweiterung ohne realloc — Deploy-Regel aus DEPLOY.md).
use anchor_lang::prelude::*;

/// PDA [b"config"] — Autoritäten, USDC-Mint, Fee-Split, Not-Aus.
#[account]
pub struct Config {
    pub admin: Pubkey,                  // 32 — Cold-Key: alle Admin-Ixs
    pub pending_admin: Pubkey,          // 32 — 2-Step-Transfer; default = keiner
    pub oracle_authority: Pubkey,       // 32 — Hot-Key des Workers: NUR publish_index
    pub keeper_authority: Pubkey,       // 32 — reserviert (liquidate ist permissionless)
    pub usdc_mint: Pubkey,              // 32
    pub treasury_usdc: Pubkey,          // 32 — Protokoll-Fee-Ziel (USDC-Token-Account)
    pub protocol_fee_share_bps: u16,    // 2  — K3: 2000 (20 %) → Treasury
    pub insurance_fee_share_bps: u16,   // 2  — K3: 3000 (30 %) → Versicherungsfonds; Rest → LP-Fee-Topf
    pub paused: bool,                   // 1
    pub bump: u8,                       // 1
    pub _padding: [u8; 66],             // 66
}

impl Config {
    pub const LEN: usize = 8 + 32 * 6 + 2 + 2 + 1 + 1 + 66; // 272
}

/// PDA [b"lp_vault"] — der eine Vault für alle Märkte (P3). Buchwerte statt
/// Token-Balances (Donation-/Inflation-Angriffe wirkungslos).
#[account]
pub struct LpVault {
    pub liquidity_vault: Pubkey,        // 32 — LP-Kapital (owned) — die Gegenseite
    pub collateral_vault: Pubkey,       // 32 — Σ Positions-Collateral (Invariante I2)
    pub insurance_vault: Pubkey,        // 32 — K3 Versicherungsfonds
    pub fee_vault: Pubkey,              // 32 — E8: abholbare LP-Fees (Akkumulator je Anteil)
    pub owned_liquidity_usd: u64,       // 8  — Buchwert des LP-Kapitals
    pub total_locked_usd: u64,          // 8  — Σ reservierte Max-Payouts (K4)
    pub traders_pnl_cache: i128,        // 16 — Σ market.marked_pnl (§4.7)
    pub total_shares: u64,              // 8  — E7: Anteile leben in LpPosition-Konten
    pub fee_pool_usd: u64,              // 8  — E8: physisch im fee_vault
    pub acc_fee_per_share: u128,        // 16 — E8: Zähler „Fees je Anteil" × FEE_ACC_SCALE, nie dekrementiert
    pub insurance_usd: u64,             // 8  — K3 Buchwert im insurance_vault
    pub lock_seconds: u32,              // 4  — E9: Sperre ab letzter Einzahlung (Devnet 300, Mainnet 7 d)
    pub max_utilization_open_bps: u16,  // 2  — Kapitel 3: Σ Reserven/TVL ≤ 70 % für Opens
    pub max_utilization_withdraw_bps: u16, // 2 — E9: Abheben nur wenn danach ≤ 85 %
    pub min_deposit_usd: u64,           // 8
    pub cum_fees_usd: u64,              // 8  — Info (saturating)
    pub cum_borrow_fees_usd: u64,       // 8  — Info
    pub bump: u8,                       // 1
    pub _padding: [u8; 39],             // 39
}

impl LpVault {
    pub const LEN: usize = 8 + 32 * 4 + 8 + 8 + 16 + 8 + 8 + 16 + 8 + 4 + 2 + 2 + 8 + 8 + 8 + 1 + 39; // 272
}

/// PDA [b"lp_position", owner] — E7: Anteile als Konto, kein Token.
#[account]
pub struct LpPosition {
    pub owner: Pubkey,                  // 32
    pub shares: u64,                    // 8
    pub principal_usd: u64,             // 8  — Info: Σ Einzahlungen − anteilige Auszahlungen
    pub fee_checkpoint: u128,           // 16 — acc_fee_per_share beim letzten Settle (E8)
    pub fees_claimed_usd: u64,          // 8  — Info
    pub unlock_ts: i64,                 // 8  — E9: frühestes Abheben
    pub bump: u8,                       // 1
    pub _padding: [u8; 31],             // 31
}

impl LpPosition {
    pub const LEN: usize = 8 + 32 + 8 + 8 + 16 + 8 + 8 + 1 + 31; // 120
}

/// PDA [b"market", market_id LE] — Oracle-State liegt IM Market (K2).
#[account]
pub struct Market {
    pub market_id: u16,                 // 2
    pub symbol: [u8; 12],               // 12 — nur Anzeige/Logs
    pub market_type: u8,                // 1  — 1 M1, 2 M2, 3 M3
    pub status: u8,                     // 1  — 0 Active, 1 ReduceOnly, 2 Paused, 3 Settlement
    pub session: u8,                    // 1  — 0 RTH, 1 off-hours, 2 closed, 3 halted (Publisher)
    pub quality: u8,                    // 1  — Bitflags vom Publisher (fair_stale, ampel_degraded, wide_conf, clamped)
    pub bump: u8,                       // 1
    pub initial_margin_rth_bps: u16,    // 2  — M1: 2000 (5x)
    pub initial_margin_offhours_bps: u16, // 2 — M1: 5000 (2x); M2/M3: beide 5000
    pub maintenance_margin_bps: u16,    // 2  — Kapitel 3: M1 500, M2/M3 1000
    pub open_fee_bps: u16,              // 2
    pub close_fee_bps: u16,             // 2
    pub liq_fee_bps: u16,               // 2  — vom Notional, gedeckelt auf Rest-Equity
    pub liq_keeper_share_bps: u16,      // 2  — 3000
    pub reserve_bps: u16,               // 2  — K4: Reserve = collateral × reserve_bps/10^4 (30000 = 3×; M2 20000)
    pub max_oi_share_bps: u16,          // 2  — OI-Cap je Seite relativ zu owned
    pub max_impact_bps: u16,            // 2
    pub max_index_age_open_sec: u16,    // 2  — kein Open ab (M1 60)
    pub max_index_age_close_sec: u16,   // 2  — Freeze ab (M1 300): kein Close, keine Liquidation
    pub max_index_change_bps: u16,      // 2  — Band je Publish (Gap-Staging)
    pub drift_limit_bps: u16,           // 2  — Circuit-Breaker: kumulierte Bewegung je Fenster
    pub drift_window_sec: u16,          // 2
    pub borrow_rate_hr_cbps: u32,       // 4  — Stundenrate bei 100 % Utilization in Centi-bp
    pub impact_scalar_usd: u64,         // 8  — μUSDC Notional je 1 bp Impact
    pub min_position_usd: u64,          // 8
    pub max_position_usd: u64,          // 8
    pub min_collateral_usd: u64,        // 8
    pub index_price: u64,               // 8  — PRICE_SCALE
    pub index_ts: i64,                  // 8  — Write-Zeit (Liveness)
    pub publish_time: i64,              // 8  — Quellen-Zeit (darf einfrieren)
    pub seq: u64,                       // 8  — strikt +1 je Publish
    pub drift_anchor_price: u64,        // 8
    pub drift_anchor_ts: i64,           // 8
    pub long_units: u64,                // 8
    pub long_cost_usd: u64,             // 8
    pub short_units: u64,               // 8
    pub short_cost_usd: u64,            // 8
    pub locked_usd: u64,                // 8
    pub marked_pnl: i64,                // 8  — Trader-PnL dieses Markts bei letzter Markierung
    pub cum_borrow_index: u128,         // 16
    pub last_accrual_ts: i64,           // 8
    // Durchgang 3 (aus dem Padding, LEN unverändert): 0 = kein Skew-Cap (Alt-Konten)
    pub max_skew_bps: u16,              // 2  — Kapitel 3: Netto-Skew-Cap je Markt (M1 750, M2 100, M3 250)
    pub settlement_price: u64,          // 8  — gesetzt von initiate_settlement (§6.4)
    pub settlement_ts: i64,             // 8
    // Kapitel 3 Regel 9 (Earnings-Fenster): temporär höhere Initial Margin für Opens,
    // gesetzt vom Publisher (set_leverage_override), nur senkend; 0 / abgelaufen = aus.
    pub override_initial_margin_bps: u16, // 2
    pub override_until_ts: i64,         // 8
    pub _padding: [u8; 12],             // 12
}

impl Market {
    pub const LEN: usize = 8
        + 2 + 12 + 1 + 1 + 1 + 1 + 1
        + 2 * 15
        + 4
        + 8 * 4
        + 8 + 8 + 8 + 8 + 8 + 8
        + 8 * 6
        + 16 + 8
        + 2 + 8 + 8
        + 2 + 8
        + 12; // 296
}

/// PDA [b"position", market, owner, side] — isolierte Margin, eine je Seite.
#[account]
pub struct Position {
    pub owner: Pubkey,                  // 32
    pub market: Pubkey,                 // 32
    pub side: u8,                       // 1
    pub bump: u8,                       // 1
    pub size_units: u64,                // 8  — SIZE_SCALE
    pub cost_usd: u64,                  // 8  — Kostenbasis (Entry-Notional)
    pub collateral_usd: u64,            // 8  — liegt physisch im collateral_vault
    pub locked_usd: u64,                // 8  — reservierter Max-Payout
    pub borrow_snapshot: u128,          // 16
    pub opened_ts: i64,                 // 8
    pub last_ts: i64,                   // 8
    pub _padding: [u8; 30],             // 30
}

impl Position {
    pub const LEN: usize = 8 + 32 + 32 + 1 + 1 + 8 + 8 + 8 + 8 + 16 + 8 + 8 + 30; // 168
}

/// Parameter für create_market / update_market_params — ein Struct, damit die
/// Validierung an einer Stelle lebt (utils::vault::validate_market_params).
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug)]
pub struct MarketParams {
    pub initial_margin_rth_bps: u16,
    pub initial_margin_offhours_bps: u16,
    pub maintenance_margin_bps: u16,
    pub open_fee_bps: u16,
    pub close_fee_bps: u16,
    pub liq_fee_bps: u16,
    pub liq_keeper_share_bps: u16,
    pub reserve_bps: u16,
    pub max_oi_share_bps: u16,
    pub max_impact_bps: u16,
    pub max_index_age_open_sec: u16,
    pub max_index_age_close_sec: u16,
    pub max_index_change_bps: u16,
    pub drift_limit_bps: u16,
    pub drift_window_sec: u16,
    pub borrow_rate_hr_cbps: u32,
    pub impact_scalar_usd: u64,
    pub min_position_usd: u64,
    pub max_position_usd: u64,
    pub min_collateral_usd: u64,
    /// Netto-Skew-Cap relativ zu owned (0 = aus); ≤ max_oi_share_bps
    pub max_skew_bps: u16,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug)]
pub struct LpVaultParams {
    pub lock_seconds: u32,
    pub max_utilization_open_bps: u16,
    pub max_utilization_withdraw_bps: u16,
    pub min_deposit_usd: u64,
}

/// Ein Eintrag im Batch-Publish (Kapitel 1 §2.2 + Kapitel 2 §1.2 Härtung).
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug)]
pub struct IndexUpdate {
    pub market_id: u16,
    pub price: u64,
    pub publish_time: i64,
    pub seq: u64,
    pub session: u8,
    pub quality: u8,
}
