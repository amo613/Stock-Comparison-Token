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

/// Initial Margin auf die Kostenbasis, Regime nach Session.
pub fn initial_margin_required(market: &Market, cost_usd: u64) -> Result<u64> {
    let bps = if market.session == SESSION_RTH {
        market.initial_margin_rth_bps
    } else {
        market.initial_margin_offhours_bps
    };
    bps_ceil(cost_usd, bps)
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
}
