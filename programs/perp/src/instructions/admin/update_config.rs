use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::ConfigUpdated;
use crate::state::Config;

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ PerpError::NotAuthorized)]
    pub config: Account<'info, Config>,
}

/// Nur gesetzte Optionen wirken. treasury_usdc wird hier nicht geprüft — der
/// Admin trägt die Verantwortung, dass es ein USDC-Token-Account ist; jede
/// Fee-Überweisung schlägt sonst laut fehl.
pub(crate) fn handler(
    ctx: Context<UpdateConfig>,
    oracle_authority: Option<Pubkey>,
    keeper_authority: Option<Pubkey>,
    treasury_usdc: Option<Pubkey>,
    paused: Option<bool>,
    pending_admin: Option<Pubkey>,
) -> Result<()> {
    let c = &mut ctx.accounts.config;
    if let Some(k) = oracle_authority {
        c.oracle_authority = k;
    }
    if let Some(k) = keeper_authority {
        c.keeper_authority = k;
    }
    if let Some(t) = treasury_usdc {
        c.treasury_usdc = t;
    }
    if let Some(p) = paused {
        c.paused = p;
    }
    if let Some(p) = pending_admin {
        c.pending_admin = p;
    }
    emit!(ConfigUpdated { admin: c.admin, timestamp: Clock::get()?.unix_timestamp });
    Ok(())
}
