use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::MarketParamsUpdated;
use crate::state::{Config, Market, MarketParams};
use crate::utils::vault::{apply_market_params, validate_market_params};

#[derive(Accounts)]
pub struct UpdateMarketParams<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ PerpError::NotAuthorized)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [MARKET_SEED, &market.market_id.to_le_bytes()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

/// Vollständiger Parametersatz (dieselbe Validierung wie create_market); wirkt nur auf künftige Checks.
pub(crate) fn handler(ctx: Context<UpdateMarketParams>, params: MarketParams) -> Result<()> {
    validate_market_params(&params)?;
    let m = &mut ctx.accounts.market;
    apply_market_params(m, &params);
    emit!(MarketParamsUpdated { market_id: m.market_id, timestamp: Clock::get()?.unix_timestamp });
    Ok(())
}
