//! Borrow-Fee (Kapitel 1 §4.3): utilization-basierte Stundenrate über einen
//! kumulativen u128-Index, lazy bei jeder Markt-Berührung; Positionen tragen
//! einen Snapshot und zahlen bei Berührung (Settle-on-Touch).
use anchor_lang::prelude::*;

use crate::constants::{BORROW_DENOM, BPS, RATE_SCALE};
use crate::errors::PerpError;
use crate::state::{LpVault, Market, Position};
use crate::utils::math::to_u64;

/// u_bps = ⌊total_locked × 10^4 / owned⌋ (0 ohne Kapital, gedeckelt auf 10^4).
pub fn utilization_bps(vault: &LpVault) -> u128 {
    if vault.owned_liquidity_usd == 0 {
        return 0;
    }
    let u = (vault.total_locked_usd as u128)
        .saturating_mul(BPS)
        / vault.owned_liquidity_usd as u128;
    u.min(BPS)
}

/// cum_borrow_index += Δt × rate_cbps × u_bps × RATE_SCALE / BORROW_DENOM
pub fn accrue_market(market: &mut Market, vault: &LpVault, now: i64) -> Result<()> {
    if market.last_accrual_ts == 0 || now <= market.last_accrual_ts {
        market.last_accrual_ts = market.last_accrual_ts.max(now);
        return Ok(());
    }
    let dt = (now - market.last_accrual_ts) as u128;
    let delta = dt
        .checked_mul(market.borrow_rate_hr_cbps as u128)
        .and_then(|v| v.checked_mul(utilization_bps(vault)))
        .and_then(|v| v.checked_mul(RATE_SCALE))
        .ok_or(PerpError::MathOverflow)?
        / BORROW_DENOM;
    market.cum_borrow_index = market
        .cum_borrow_index
        .checked_add(delta)
        .ok_or(PerpError::MathOverflow)?;
    market.last_accrual_ts = now;
    Ok(())
}

/// Aufgelaufene Fee seit dem Snapshot, aufgerundet (Trader zahlt AUF).
pub fn accrued_fee(position: &Position, market: &Market) -> Result<u64> {
    let since = market
        .cum_borrow_index
        .checked_sub(position.borrow_snapshot)
        .ok_or(PerpError::MathOverflow)?;
    if since == 0 || position.cost_usd == 0 {
        return Ok(0);
    }
    let prod = (position.cost_usd as u128)
        .checked_mul(since)
        .ok_or(PerpError::MathOverflow)?;
    let fee = prod / RATE_SCALE + if prod % RATE_SCALE == 0 { 0 } else { 1 };
    to_u64(fee)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vault(owned: u64, locked: u64) -> LpVault {
        LpVault {
            liquidity_vault: Pubkey::default(),
            collateral_vault: Pubkey::default(),
            insurance_vault: Pubkey::default(),
            fee_vault: Pubkey::default(),
            owned_liquidity_usd: owned,
            total_locked_usd: locked,
            traders_pnl_cache: 0,
            total_shares: 0,
            fee_pool_usd: 0,
            acc_fee_per_share: 0,
            insurance_usd: 0,
            lock_seconds: 0,
            max_utilization_open_bps: 7000,
            max_utilization_withdraw_bps: 8500,
            min_deposit_usd: 0,
            cum_fees_usd: 0,
            cum_borrow_fees_usd: 0,
            bump: 0,
            _padding: [0; 39],
        }
    }

    #[test]
    fn one_hour_full_utilization_at_5bp_costs_5bp() {
        // Kontrollrechnung aus §4.3: 500 cbps, 1 h, u = 100 % ⇒ Δindex = 5e8 ⇒ 5 bp
        let mut m = Market {
            market_id: 1,
            symbol: [0; 12],
            market_type: 1,
            status: 0,
            session: 0,
            quality: 0,
            bump: 0,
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
            borrow_rate_hr_cbps: 500,
            impact_scalar_usd: 20_000_000_000,
            min_position_usd: 10_000_000,
            max_position_usd: 25_000_000_000,
            min_collateral_usd: 5_000_000,
            index_price: 0,
            index_ts: 0,
            publish_time: 0,
            seq: 0,
            drift_anchor_price: 0,
            drift_anchor_ts: 0,
            long_units: 0,
            long_cost_usd: 0,
            short_units: 0,
            short_cost_usd: 0,
            locked_usd: 0,
            marked_pnl: 0,
            cum_borrow_index: 0,
            last_accrual_ts: 1_000,
            max_skew_bps: 750,
            settlement_price: 0,
            settlement_ts: 0,
            override_initial_margin_bps: 0,
            override_until_ts: 0,
            _padding: [0; 12],
        };
        accrue_market(&mut m, &vault(100, 100), 4_600).unwrap();
        assert_eq!(m.cum_borrow_index, 500_000_000);
        let p = Position {
            owner: Pubkey::default(),
            market: Pubkey::default(),
            side: 1,
            bump: 0,
            size_units: 0,
            cost_usd: 1_000_000_000, // 1.000 USDC Notional
            collateral_usd: 0,
            locked_usd: 0,
            borrow_snapshot: 0,
            opened_ts: 0,
            last_ts: 0,
            _padding: [0; 30],
        };
        assert_eq!(accrued_fee(&p, &m).unwrap(), 500_000); // 0,50 USDC = 5 bp
    }
}
