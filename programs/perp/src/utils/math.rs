//! Fixed-Point-Helfer (Kapitel 1 §5): jede Multiplikation in u128/i128, Division
//! mit expliziter Rundungsrichtung, Rückkonversion geprüft — kein nacktes `as`.
use anchor_lang::prelude::*;

use crate::errors::PerpError;

pub fn to_u64(v: u128) -> Result<u64> {
    u64::try_from(v).map_err(|_| error!(PerpError::MathOverflow))
}

pub fn to_i64(v: i128) -> Result<i64> {
    i64::try_from(v).map_err(|_| error!(PerpError::MathOverflow))
}

pub fn to_u16(v: u128) -> Result<u16> {
    u16::try_from(v).map_err(|_| error!(PerpError::MathOverflow))
}

/// ⌊a × b / c⌋
pub fn mul_div_floor(a: u64, b: u128, c: u128) -> Result<u64> {
    require!(c > 0, PerpError::MathOverflow);
    let v = (a as u128).checked_mul(b).ok_or(PerpError::MathOverflow)? / c;
    to_u64(v)
}

/// ⌈a × b / c⌉
pub fn mul_div_ceil(a: u64, b: u128, c: u128) -> Result<u64> {
    require!(c > 0, PerpError::MathOverflow);
    let prod = (a as u128).checked_mul(b).ok_or(PerpError::MathOverflow)?;
    let v = prod / c + if prod % c == 0 { 0 } else { 1 };
    to_u64(v)
}

/// Notional in μUSDC: size × price / SIZE_SCALE, floor.
pub fn notional_floor(size_units: u64, price: u64) -> Result<u64> {
    mul_div_floor(size_units, price as u128, crate::constants::SIZE_SCALE)
}

/// Notional in μUSDC: size × price / SIZE_SCALE, ceil.
pub fn notional_ceil(size_units: u64, price: u64) -> Result<u64> {
    mul_div_ceil(size_units, price as u128, crate::constants::SIZE_SCALE)
}

/// bp-Anteil eines Betrags, aufgerundet (Trader zahlt AUF).
pub fn bps_ceil(amount: u64, bps: u16) -> Result<u64> {
    mul_div_ceil(amount, bps as u128, crate::constants::BPS)
}

/// bp-Anteil eines Betrags, abgerundet (Trader/Dritte erhalten AB).
pub fn bps_floor(amount: u64, bps: u16) -> Result<u64> {
    mul_div_floor(amount, bps as u128, crate::constants::BPS)
}

pub fn add_u64(a: u64, b: u64) -> Result<u64> {
    a.checked_add(b).ok_or_else(|| error!(PerpError::MathOverflow))
}

pub fn sub_u64(a: u64, b: u64) -> Result<u64> {
    a.checked_sub(b).ok_or_else(|| error!(PerpError::MathOverflow))
}

pub fn add_i128(a: i128, b: i128) -> Result<i128> {
    a.checked_add(b).ok_or_else(|| error!(PerpError::MathOverflow))
}

pub fn sub_i128(a: i128, b: i128) -> Result<i128> {
    a.checked_sub(b).ok_or_else(|| error!(PerpError::MathOverflow))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rounding_directions() {
        assert_eq!(mul_div_floor(10, 1, 3).unwrap(), 3);
        assert_eq!(mul_div_ceil(10, 1, 3).unwrap(), 4);
        assert_eq!(mul_div_ceil(9, 1, 3).unwrap(), 3);
        assert_eq!(bps_ceil(1_000_000, 8).unwrap(), 800);
        assert_eq!(bps_ceil(1, 8).unwrap(), 1);
        assert_eq!(bps_floor(1, 8).unwrap(), 0);
    }

    #[test]
    fn notional_scale() {
        // 2 Einheiten (2e6) × 312,44 $ (312_440_000) = 624,88 $
        assert_eq!(notional_floor(2_000_000, 312_440_000).unwrap(), 624_880_000);
    }
}
