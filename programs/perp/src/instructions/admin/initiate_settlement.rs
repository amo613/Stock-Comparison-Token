//! Settlement einleiten (Kapitel 1 §6.4 / Kapitel 3 K5-Nachfolger): Admin friert
//! den Markt beim Settlement-Preis (Off-Chain-TWAP) ein. Danach kein Open/Close
//! mehr; jede Position wird permissionless per force_settle_position zu diesem
//! Preis abgerechnet — ohne Impact, ohne Fee, PnL auf die Reserve gedeckelt.
use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::SettlementInitiated;
use crate::state::{Config, Market};

#[derive(Accounts)]
pub struct InitiateSettlement<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ PerpError::NotAuthorized)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [MARKET_SEED, &market.market_id.to_le_bytes()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

pub(crate) fn handler(ctx: Context<InitiateSettlement>, settlement_price: u64) -> Result<()> {
    require!(settlement_price > 0, PerpError::InvalidPrice);
    let m = &mut ctx.accounts.market;
    require!(m.status != STATUS_SETTLEMENT, PerpError::MarketInSettlement);
    let now = Clock::get()?.unix_timestamp;
    m.status = STATUS_SETTLEMENT;
    m.settlement_price = settlement_price;
    m.settlement_ts = now;
    emit!(SettlementInitiated { market_id: m.market_id, settlement_price, timestamp: now });
    Ok(())
}
