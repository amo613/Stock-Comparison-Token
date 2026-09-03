use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::AdminTransferred;
use crate::state::Config;

#[derive(Accounts)]
pub struct AcceptAdmin<'info> {
    pub pending_admin: Signer<'info>,
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        constraint = config.pending_admin == pending_admin.key() && config.pending_admin != Pubkey::default() @ PerpError::NotAuthorized,
    )]
    pub config: Account<'info, Config>,
}

/// 2-Step-Transfer: der neue Admin muss selbst signieren.
pub(crate) fn handler(ctx: Context<AcceptAdmin>) -> Result<()> {
    let c = &mut ctx.accounts.config;
    let old = c.admin;
    c.admin = c.pending_admin;
    c.pending_admin = Pubkey::default();
    emit!(AdminTransferred { old, new: c.admin, timestamp: Clock::get()?.unix_timestamp });
    Ok(())
}
