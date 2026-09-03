use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::MarketStatusChanged;
use crate::state::{Config, Market};

#[derive(Accounts)]
pub struct SetMarketStatus<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ PerpError::NotAuthorized)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [MARKET_SEED, &market.market_id.to_le_bytes()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

/// Active / ReduceOnly / Paused — Settlement hat eine eigene Instruktion (Durchgang 3).
pub(crate) fn handler(ctx: Context<SetMarketStatus>, status: u8) -> Result<()> {
    require!(status <= STATUS_PAUSED, PerpError::InvalidParam);
    let m = &mut ctx.accounts.market;
    require!(m.status != STATUS_SETTLEMENT, PerpError::MarketInSettlement);
    if status == STATUS_ACTIVE {
        require!(m.index_ts > 0, PerpError::NeverPublished);
    }
    let old = m.status;
    m.status = status;
    emit!(MarketStatusChanged { market_id: m.market_id, old, new: status, timestamp: Clock::get()?.unix_timestamp });
    Ok(())
}
