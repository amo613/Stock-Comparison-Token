//! Vault-Buchführung: NAV (§4.6), Re-Mark des PnL-Cache (§4.7), Fee-Split (K3),
//! Reserve/Locked (K4), OI-Caps (§4.8), Parameter-Validierung.
use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::PerpError;
use crate::state::{Config, LpVault, LpVaultParams, Market, MarketParams, Position};
use crate::utils::math::*;

/// nav = owned − traders_pnl_cache (i128). ≤ 0 ⇒ VaultInsolvent für LP-Operationen.
pub fn nav(vault: &LpVault) -> Result<i128> {
    sub_i128(vault.owned_liquidity_usd as i128, vault.traders_pnl_cache)
}

/// Anteilspreis × 1e6 (Anzeige/Events), 1e6 ohne Anteile.
pub fn nav_per_share_e6(vault: &LpVault) -> Result<u64> {
    if vault.total_shares == 0 {
        return Ok(1_000_000);
    }
    let n = nav(vault)?;
    if n <= 0 {
        return Ok(0);
    }
    to_u64((n as u128).checked_mul(1_000_000).ok_or(PerpError::MathOverflow)? / vault.total_shares as u128)
}

pub struct FeeSplit {
    pub lp: u64,
    pub insurance: u64,
    pub protocol: u64,
    /// true ⇒ keine Anteile: LP-Anteil geht in owned (liquidity_vault) statt fee_vault
    pub lp_to_owned: bool,
}

/// Bucht eine Gebühr (Open/Close/Borrow/Liq-Rest) nach K3-Split; Transfers macht der Aufrufer.
pub fn book_fee(vault: &mut LpVault, config: &Config, fee: u64) -> Result<FeeSplit> {
    let protocol = bps_floor(fee, config.protocol_fee_share_bps)?;
    let insurance = bps_floor(fee, config.insurance_fee_share_bps)?;
    let lp = sub_u64(sub_u64(fee, protocol)?, insurance)?;
    let lp_to_owned = vault.total_shares == 0;
    if lp_to_owned {
        vault.owned_liquidity_usd = add_u64(vault.owned_liquidity_usd, lp)?;
    } else {
        vault.acc_fee_per_share = vault
            .acc_fee_per_share
            .checked_add((lp as u128).checked_mul(FEE_ACC_SCALE).ok_or(PerpError::MathOverflow)? / vault.total_shares as u128)
            .ok_or(PerpError::MathOverflow)?;
        vault.fee_pool_usd = add_u64(vault.fee_pool_usd, lp)?;
    }
    vault.insurance_usd = add_u64(vault.insurance_usd, insurance)?;
    vault.cum_fees_usd = vault.cum_fees_usd.saturating_add(fee);
    Ok(FeeSplit { lp, insurance, protocol, lp_to_owned })
}

/// Abholbare LP-Fees einer Position (E8), abgerundet.
pub fn pending_lp_fees(vault: &LpVault, shares: u64, checkpoint: u128) -> Result<u64> {
    if vault.acc_fee_per_share <= checkpoint || shares == 0 {
        return Ok(0);
    }
    let since = vault.acc_fee_per_share - checkpoint;
    to_u64((shares as u128).checked_mul(since).ok_or(PerpError::MathOverflow)? / FEE_ACC_SCALE)
}

/// Re-Mark (§4.7): Markt-PnL zum Preis neu, Delta in den Vault-Cache; positiv geclampt auf locked.
pub fn re_mark(market: &mut Market, vault: &mut LpVault, price: u64) -> Result<()> {
    let long_val = notional_floor(market.long_units, price)? as i128;
    let short_val = notional_ceil(market.short_units, price)? as i128;
    let pnl = sub_i128(
        add_i128(long_val, market.short_cost_usd as i128)?,
        add_i128(market.long_cost_usd as i128, short_val)?,
    )?;
    let clamped = pnl.min(market.locked_usd as i128);
    vault.traders_pnl_cache = add_i128(
        vault.traders_pnl_cache,
        sub_i128(clamped, market.marked_pnl as i128)?,
    )?;
    market.marked_pnl = to_i64(clamped)?;
    Ok(())
}

/// Reserve (K4) = ⌈collateral × reserve_bps / 10^4⌉ — neu berechnet, wenn sich Collateral ändert.
pub fn reserve_for(market: &Market, collateral_usd: u64) -> Result<u64> {
    bps_ceil(collateral_usd, market.reserve_bps)
}

/// Setzt position.locked auf den Sollwert und zieht das Delta durch Markt + Vault.
pub fn sync_locked(position: &mut Position, market: &mut Market, vault: &mut LpVault) -> Result<()> {
    let target = if position.size_units == 0 { 0 } else { reserve_for(market, position.collateral_usd)? };
    let old = position.locked_usd;
    if target >= old {
        let d = target - old;
        market.locked_usd = add_u64(market.locked_usd, d)?;
        vault.total_locked_usd = add_u64(vault.total_locked_usd, d)?;
    } else {
        let d = old - target;
        market.locked_usd = sub_u64(market.locked_usd, d)?;
        vault.total_locked_usd = sub_u64(vault.total_locked_usd, d)?;
    }
    position.locked_usd = target;
    Ok(())
}

/// OI-Cap je Seite (relativ zu owned) und Vault-Cap (Utilization für Opens).
pub fn check_caps(market: &Market, vault: &LpVault, side: u8) -> Result<()> {
    let side_cost = if side == SIDE_LONG { market.long_cost_usd } else { market.short_cost_usd };
    let side_cap = bps_floor(vault.owned_liquidity_usd, market.max_oi_share_bps)?;
    require!(side_cost <= side_cap, PerpError::OiCapExceeded);
    let vault_cap = bps_floor(vault.owned_liquidity_usd, vault.max_utilization_open_bps)?;
    require!(vault.total_locked_usd <= vault_cap, PerpError::VaultUtilizationFull);
    Ok(())
}

pub fn validate_market_params(p: &MarketParams) -> Result<()> {
    // Maintenance explizit unter 100 % halten; Gap-Rechnung in u32, damit kein u16-Überlauf
    // (Panic statt sauberem InvalidParam) möglich ist.
    require!(
        p.maintenance_margin_bps >= MIN_MAINTENANCE_MARGIN_BPS && (p.maintenance_margin_bps as u128) < BPS,
        PerpError::InvalidParam
    );
    let min_initial = p.maintenance_margin_bps as u32 + MARGIN_GAP_MIN_BPS as u32;
    require!(p.initial_margin_rth_bps as u32 >= min_initial, PerpError::InvalidParam);
    require!(p.initial_margin_offhours_bps as u32 >= min_initial, PerpError::InvalidParam);
    require!(p.initial_margin_rth_bps <= 10_000 && p.initial_margin_offhours_bps <= 10_000, PerpError::InvalidParam);
    require!(p.open_fee_bps <= MAX_FEE_BPS && p.close_fee_bps <= MAX_FEE_BPS && p.liq_fee_bps <= MAX_FEE_BPS, PerpError::InvalidParam);
    require!(p.liq_keeper_share_bps <= 10_000, PerpError::InvalidParam);
    require!(p.reserve_bps > 0 && p.reserve_bps <= MAX_RESERVE_BPS, PerpError::InvalidParam);
    require!(p.max_oi_share_bps > 0 && p.max_oi_share_bps <= MAX_OI_SHARE_BPS, PerpError::InvalidParam);
    require!(p.impact_scalar_usd > 0, PerpError::InvalidParam);
    require!(p.max_index_age_open_sec >= MIN_INDEX_AGE_SEC && p.max_index_age_open_sec <= MAX_INDEX_AGE_SEC, PerpError::InvalidParam);
    require!(p.max_index_age_close_sec >= p.max_index_age_open_sec && p.max_index_age_close_sec <= MAX_INDEX_AGE_SEC, PerpError::InvalidParam);
    require!(p.max_index_change_bps > 0 && p.max_index_change_bps <= 5_000, PerpError::InvalidParam);
    require!(p.drift_limit_bps > 0 && p.drift_window_sec > 0, PerpError::InvalidParam);
    require!(p.min_position_usd > 0 && p.max_position_usd >= p.min_position_usd, PerpError::InvalidParam);
    Ok(())
}

pub fn validate_vault_params(p: &LpVaultParams) -> Result<()> {
    require!(p.lock_seconds <= MAX_LOCK_SECONDS, PerpError::InvalidParam);
    require!(p.max_utilization_open_bps > 0 && p.max_utilization_open_bps <= MAX_UTILIZATION_CAP_BPS, PerpError::InvalidParam);
    require!(p.max_utilization_withdraw_bps >= p.max_utilization_open_bps && p.max_utilization_withdraw_bps <= MAX_UTILIZATION_CAP_BPS, PerpError::InvalidParam);
    Ok(())
}

pub fn apply_market_params(market: &mut Market, p: &MarketParams) {
    market.initial_margin_rth_bps = p.initial_margin_rth_bps;
    market.initial_margin_offhours_bps = p.initial_margin_offhours_bps;
    market.maintenance_margin_bps = p.maintenance_margin_bps;
    market.open_fee_bps = p.open_fee_bps;
    market.close_fee_bps = p.close_fee_bps;
    market.liq_fee_bps = p.liq_fee_bps;
    market.liq_keeper_share_bps = p.liq_keeper_share_bps;
    market.reserve_bps = p.reserve_bps;
    market.max_oi_share_bps = p.max_oi_share_bps;
    market.max_impact_bps = p.max_impact_bps;
    market.max_index_age_open_sec = p.max_index_age_open_sec;
    market.max_index_age_close_sec = p.max_index_age_close_sec;
    market.max_index_change_bps = p.max_index_change_bps;
    market.drift_limit_bps = p.drift_limit_bps;
    market.drift_window_sec = p.drift_window_sec;
    market.borrow_rate_hr_cbps = p.borrow_rate_hr_cbps;
    market.impact_scalar_usd = p.impact_scalar_usd;
    market.min_position_usd = p.min_position_usd;
    market.max_position_usd = p.max_position_usd;
    market.min_collateral_usd = p.min_collateral_usd;
}

/// Handelbarkeit nach Session (E1): nur RTH und Off-Hours; zu/halted ⇒ nichts.
pub fn require_trading_session(market: &Market) -> Result<()> {
    require!(
        market.session == SESSION_RTH || market.session == SESSION_OFF_HOURS,
        PerpError::SessionClosed
    );
    Ok(())
}

pub fn require_fresh(market: &Market, now: i64, max_age_sec: u16) -> Result<()> {
    require!(market.index_ts > 0 && now - market.index_ts <= max_age_sec as i64, PerpError::IndexStale);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn m1() -> MarketParams {
        MarketParams {
            initial_margin_rth_bps: 2000,
            initial_margin_offhours_bps: 5000,
            maintenance_margin_bps: 500,
            open_fee_bps: 8,
            close_fee_bps: 8,
            liq_fee_bps: 100,
            liq_keeper_share_bps: 3000,
            reserve_bps: 30000,
            max_oi_share_bps: 1500,
            max_impact_bps: 50,
            max_index_age_open_sec: 60,
            max_index_age_close_sec: 300,
            max_index_change_bps: 750,
            drift_limit_bps: 500,
            drift_window_sec: 300,
            borrow_rate_hr_cbps: 200,
            impact_scalar_usd: 20_000_000_000,
            min_position_usd: 10_000_000,
            max_position_usd: 2_500_000_000,
            min_collateral_usd: 10_000_000,
        }
    }

    #[test]
    fn maintenance_margin_is_bounded_without_overflow() {
        assert!(validate_market_params(&m1()).is_ok());
        let mut too_high = m1();
        too_high.maintenance_margin_bps = 10_000;
        assert!(validate_market_params(&too_high).is_err());
        // u16::MAX + Gap würde in u16 überlaufen — muss sauber als InvalidParam enden
        let mut absurd = m1();
        absurd.maintenance_margin_bps = u16::MAX;
        assert!(validate_market_params(&absurd).is_err());
        let mut gap = m1();
        gap.initial_margin_rth_bps = 700; // 500 + 250 = 750 nötig
        assert!(validate_market_params(&gap).is_err());
    }
}
