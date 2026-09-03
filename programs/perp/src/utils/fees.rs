//! Gebühren physisch verteilen (K3) und Borrow-Fees bei Berührung abrechnen.
use anchor_lang::prelude::*;

use crate::state::{Config, LpVault, Market, Position};
use crate::utils::borrow::{accrue_market, accrued_fee};
use crate::utils::math::sub_u64;
use crate::utils::transfer::usdc_from_vault;
use crate::utils::vault::{book_fee, FeeSplit};

/// Ziel-Konten einer Gebühr; `source` ist immer der collateral_vault.
pub struct FeeSinks<'a, 'info> {
    pub source: &'a AccountInfo<'info>,
    pub liquidity: &'a AccountInfo<'info>,
    pub fee: &'a AccountInfo<'info>,
    pub insurance: &'a AccountInfo<'info>,
    pub treasury: &'a AccountInfo<'info>,
    pub lp_vault: &'a AccountInfo<'info>,
    pub lp_vault_bump: u8,
    pub token_program: &'a AccountInfo<'info>,
}

/// Bucht und überweist eine Gebühr aus dem Collateral-Vault nach K3-Split.
pub fn pay_fee(sinks: &FeeSinks, vault: &mut LpVault, config: &Config, fee: u64) -> Result<FeeSplit> {
    let split = book_fee(vault, config, fee)?;
    let lp_target = if split.lp_to_owned { sinks.liquidity } else { sinks.fee };
    usdc_from_vault(sinks.source, lp_target, sinks.lp_vault, sinks.lp_vault_bump, sinks.token_program, split.lp)?;
    usdc_from_vault(sinks.source, sinks.insurance, sinks.lp_vault, sinks.lp_vault_bump, sinks.token_program, split.insurance)?;
    usdc_from_vault(sinks.source, sinks.treasury, sinks.lp_vault, sinks.lp_vault_bump, sinks.token_program, split.protocol)?;
    Ok(split)
}

pub struct BorrowSettlement {
    pub paid: u64,
    /// aufgelaufene Fee überstieg das Collateral — Position ist nur noch liquidierbar
    pub exhausted: bool,
}

/// Settle-on-Touch (§4.3): Markt akkruieren, Fee der Position vom Collateral nehmen, Snapshot rollen.
pub fn settle_borrow(
    position: &mut Position,
    market: &mut Market,
    vault: &mut LpVault,
    config: &Config,
    sinks: &FeeSinks,
    now: i64,
) -> Result<BorrowSettlement> {
    accrue_market(market, vault, now)?;
    let fee = accrued_fee(position, market)?;
    let paid = fee.min(position.collateral_usd);
    if paid > 0 {
        position.collateral_usd = sub_u64(position.collateral_usd, paid)?;
        pay_fee(sinks, vault, config, paid)?;
        vault.cum_borrow_fees_usd = vault.cum_borrow_fees_usd.saturating_add(paid);
    }
    position.borrow_snapshot = market.cum_borrow_index;
    position.last_ts = now;
    Ok(BorrowSettlement { paid, exhausted: fee > paid })
}
