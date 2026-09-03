use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, TokenAccount};

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::ConfigInitialized;
use crate::state::Config;

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = Config::LEN, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(constraint = treasury_usdc.mint == usdc_mint.key() @ PerpError::InvalidParam)]
    pub treasury_usdc: Account<'info, TokenAccount>,
    pub system_program: Program<'info, System>,
}

pub(crate) fn handler(ctx: Context<InitConfig>, protocol_fee_share_bps: u16, insurance_fee_share_bps: u16) -> Result<()> {
    require!(
        (protocol_fee_share_bps as u32 + insurance_fee_share_bps as u32) <= 10_000,
        PerpError::InvalidParam
    );
    let c = &mut ctx.accounts.config;
    c.admin = ctx.accounts.admin.key();
    c.pending_admin = Pubkey::default();
    // Oracle/Keeper starten auf dem Admin und werden per update_config rotiert (Hot-Key ≠ Cold-Key).
    c.oracle_authority = ctx.accounts.admin.key();
    c.keeper_authority = ctx.accounts.admin.key();
    c.usdc_mint = ctx.accounts.usdc_mint.key();
    c.treasury_usdc = ctx.accounts.treasury_usdc.key();
    c.protocol_fee_share_bps = protocol_fee_share_bps;
    c.insurance_fee_share_bps = insurance_fee_share_bps;
    c.paused = false;
    c.bump = ctx.bumps.config;
    emit!(ConfigInitialized {
        admin: c.admin,
        usdc_mint: c.usdc_mint,
        timestamp: Clock::get()?.unix_timestamp,
    });
    Ok(())
}
