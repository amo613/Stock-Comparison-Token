use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::MarketCreated;
use crate::state::{Config, Market, MarketParams};
use crate::utils::vault::{apply_market_params, validate_market_params};

#[derive(Accounts)]
#[instruction(market_id: u16)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ PerpError::NotAuthorized)]
    pub config: Account<'info, Config>,
    #[account(init, payer = admin, space = Market::LEN, seeds = [MARKET_SEED, &market_id.to_le_bytes()], bump)]
    pub market: Account<'info, Market>,
    pub system_program: Program<'info, System>,
}

/// Markt startet PAUSED: erst nach dem ersten Publish schaltet der Admin aktiv.
pub(crate) fn handler(ctx: Context<CreateMarket>, market_id: u16, symbol: [u8; 12], market_type: u8, params: MarketParams) -> Result<()> {
    require!(
        market_type == MARKET_TYPE_INDEX || market_type == MARKET_TYPE_CONVERGENCE || market_type == MARKET_TYPE_PRE_IPO,
        PerpError::InvalidParam
    );
    validate_market_params(&params)?;
    let m = &mut ctx.accounts.market;
    m.market_id = market_id;
    m.symbol = symbol;
    m.market_type = market_type;
    m.status = STATUS_PAUSED;
    m.session = SESSION_CLOSED;
    m.bump = ctx.bumps.market;
    apply_market_params(m, &params);
    emit!(MarketCreated { market_id, market_type, timestamp: Clock::get()?.unix_timestamp });
    Ok(())
}
