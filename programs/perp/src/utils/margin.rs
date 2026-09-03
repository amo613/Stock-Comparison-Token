//! PnL, Equity, Margin-Anforderungen, Impact und Exec-Preise (Kapitel 1 §4.1–4.4).
//! Rundung immer pro Vault (§5.1).
use anchor_lang::prelude::*;

use crate::constants::{BPS, SESSION_RTH, SIDE_LONG};
use crate::errors::PerpError;
use crate::state::Market;
use crate::utils::math::{bps_ceil, mul_div_ceil, mul_div_floor, notional_ceil, notional_floor, to_u16};

/// Long: ⌊S×P/1e6⌋ − cost · Short: cost − ⌈S×P/1e6⌉ (i128).
pub fn pnl(side: u8, size_units: u64, cost_usd: u64, price: u64) -> Result<i128> {
    if side == SIDE_LONG {
        Ok(notional_floor(size_units, price)? as i128 - cost_usd as i128)
    } else {
        Ok(cost_usd as i128 - notional_ceil(size_units, price)? as i128)
    }
}

pub fn equity(collateral_usd: u64, pnl: i128) -> i128 {
    collateral_usd as i128 + pnl
}

/// Initial-Margin-Satz: Regime nach Session, angehoben durch ein laufendes
/// Earnings-Override (Kapitel 3 Regel 9) — das Override kann den Hebel nur senken.
pub fn initial_margin_bps(market: &Market, now: i64) -> u16 {
    let session_bps = if market.session == SESSION_RTH {
        market.initial_margin_rth_bps
    } else {
        market.initial_margin_offhours_bps
    };
    if market.override_initial_margin_bps > 0 && now < market.override_until_ts {
        session_bps.max(market.override_initial_margin_bps)
    } else {
        session_bps
    }
}

/// Initial Margin auf die Kostenbasis.
pub fn initial_margin_required(market: &Market, cost_usd: u64, now: i64) -> Result<u64> {
    bps_ceil(cost_usd, initial_margin_bps(market, now))
}

/// Maintenance Margin auf das aktuelle Notional (aufgerundet).
pub fn maintenance_required(market: &Market, size_units: u64, price: u64) -> Result<u64> {
    bps_ceil(notional_ceil(size_units, price)?, market.maintenance_margin_bps)
}

/// impact_bps = ⌈notional / impact_scalar⌉, Reject über dem Deckel.
pub fn impact_bps(market: &Market, notional_usd: u64) -> Result<u16> {
    require!(market.impact_scalar_usd > 0, PerpError::InvalidParam);
    let v = (notional_usd as u128 + market.impact_scalar_usd as u128 - 1) / market.impact_scalar_usd as u128;
    let bps = to_u16(v)?;
    require!(bps <= market.max_impact_bps, PerpError::ImpactTooLarge);
    Ok(bps)
}

/// Exec-Preis gegen den Trader: `worse_up` = Preis wird nach oben verschoben
/// (Long-Open, Short-Close), sonst nach unten (Short-Open, Long-Close).
pub fn exec_price(index_price: u64, impact: u16, worse_up: bool) -> Result<u64> {
    if worse_up {
        mul_div_ceil(index_price, BPS + impact as u128, BPS)
    } else {
        mul_div_floor(index_price, BPS - impact as u128, BPS)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pnl_signs_and_rounding() {
        // 1 Einheit, Kosten 100 $, Preis 110 $
        assert_eq!(pnl(1, 1_000_000, 100_000_000, 110_000_000).unwrap(), 10_000_000);
        assert_eq!(pnl(2, 1_000_000, 100_000_000, 110_000_000).unwrap(), -10_000_000);
        // Short: Bewertung AUF (Schuld), Long: AB — 1/3 Einheit bei 100 $
        let l = pnl(1, 333_333, 33_333_300, 100_000_000).unwrap();
        let s = pnl(2, 333_333, 33_333_300, 100_000_000).unwrap();
        assert!(l <= 0 && s <= 0, "Rundung darf nie dem Trader schenken: {l} {s}");
    }

    #[test]
    fn exec_price_shifts_against_trader() {
        assert_eq!(exec_price(100_000_000, 5, true).unwrap(), 100_050_000);
        assert_eq!(exec_price(100_000_000, 5, false).unwrap(), 99_950_000);
    }

    #[test]
    fn earnings_override_only_lowers_leverage_and_expires() {
        let mut m = Market {
            market_id: 1, symbol: [0; 12], market_type: 1, status: 0, session: 0, quality: 0, bump: 0,
            initial_margin_rth_bps: 2000, initial_margin_offhours_bps: 5000, maintenance_margin_bps: 500,
            open_fee_bps: 8, close_fee_bps: 8, liq_fee_bps: 100, liq_keeper_share_bps: 3000, reserve_bps: 30000,
            max_oi_share_bps: 1500, max_impact_bps: 50, max_index_age_open_sec: 60, max_index_age_close_sec: 300,
            max_index_change_bps: 750, drift_limit_bps: 500, drift_window_sec: 300, borrow_rate_hr_cbps: 200,
            impact_scalar_usd: 20_000_000_000, min_position_usd: 10_000_000, max_position_usd: 2_500_000_000,
            min_collateral_usd: 10_000_000, index_price: 0, index_ts: 0, publish_time: 0, seq: 0,
            drift_anchor_price: 0, drift_anchor_ts: 0, long_units: 0, long_cost_usd: 0, short_units: 0,
            short_cost_usd: 0, locked_usd: 0, marked_pnl: 0, cum_borrow_index: 0, last_accrual_ts: 0,
            max_skew_bps: 750, settlement_price: 0, settlement_ts: 0,
            override_initial_margin_bps: 0, override_until_ts: 0, _padding: [0; 12],
        };
        assert_eq!(initial_margin_bps(&m, 1_000), 2000); // RTH 5x, kein Override
        m.override_initial_margin_bps = 3333; // Earnings: max 3x bis t = 2_000
        m.override_until_ts = 2_000;
        assert_eq!(initial_margin_bps(&m, 1_000), 3333);
        assert_eq!(initial_margin_bps(&m, 2_000), 2000); // abgelaufen (until exklusiv) ⇒ wieder 5x
        m.session = 1; // Off-hours 2x bleibt strenger als das Override
        assert_eq!(initial_margin_bps(&m, 1_000), 5000);
        // 33,33 % von 1.600,16 = 533,333328 (exakt teilbar, kein Aufrunden nötig)
        m.session = 0;
        assert_eq!(initial_margin_required(&m, 1_600_160_000, 1_000).unwrap(), 533_333_328);
    }
}
