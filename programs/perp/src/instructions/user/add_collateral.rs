//! Margin nachschießen — in jedem Status außer Paused, in jeder Session (die
//! Rettung vor der Liquidation muss immer möglich sein).
use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::CollateralAdded;
use crate::state::{Config, LpVault, Market, Position};
use crate::utils::fees::{settle_borrow, FeeSinks};
use crate::utils::math::add_u64;
use crate::utils::transfer::usdc_from_user;
use crate::utils::vault::sync_locked;

#[derive(Accounts)]
pub struct AddCollateral<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, constraint = !config.paused @ PerpError::Paused)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [LP_VAULT_SEED], bump = lp_vault.bump)]
    pub lp_vault: Box<Account<'info, LpVault>>,
    #[account(mut, seeds = [MARKET_SEED, &market.market_id.to_le_bytes()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), trader.key().as_ref(), &[position.side]],
        bump = position.bump,
        constraint = position.owner == trader.key() @ PerpError::NotAuthorized,
    )]
    pub position: Box<Account<'info, Position>>,
    #[account(
        mut,
        constraint = trader_usdc.mint == config.usdc_mint @ PerpError::InvalidParam,
        constraint = trader_usdc.owner == trader.key() @ PerpError::NotAuthorized,
    )]
    pub trader_usdc: Box<Account<'info, TokenAccount>>,
    #[account(mut, address = lp_vault.collateral_vault @ PerpError::InvalidParam)]
    pub collateral_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, address = lp_vault.liquidity_vault @ PerpError::InvalidParam)]
    pub liquidity_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, address = lp_vault.fee_vault @ PerpError::InvalidParam)]
    pub fee_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, address = lp_vault.insurance_vault @ PerpError::InvalidParam)]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, address = config.treasury_usdc @ PerpError::InvalidParam)]
    pub treasury_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

pub(crate) fn handler(ctx: Context<AddCollateral>, amount: u64) -> Result<()> {
    require!(amount > 0, PerpError::InvalidParam);
    let now = Clock::get()?.unix_timestamp;
    let config = &ctx.accounts.config;
    let vault = &mut ctx.accounts.lp_vault;
    let market = &mut ctx.accounts.market;
    let position = &mut ctx.accounts.position;
    require!(market.status != STATUS_PAUSED, PerpError::MarketNotActive);

    let lp_vault_info = vault.to_account_info();
    let sinks = FeeSinks {
        source: &ctx.accounts.collateral_vault.to_account_info(),
        liquidity: &ctx.accounts.liquidity_vault.to_account_info(),
        fee: &ctx.accounts.fee_vault.to_account_info(),
        insurance: &ctx.accounts.insurance_vault.to_account_info(),
        treasury: &ctx.accounts.treasury_usdc.to_account_info(),
        lp_vault: &lp_vault_info,
        lp_vault_bump: vault.bump,
        token_program: &ctx.accounts.token_program.to_account_info(),
    };
    // Erst nachschießen, dann settlen — so rettet der Nachschuss auch eine fast leere Margin.
    usdc_from_user(
        &ctx.accounts.trader_usdc.to_account_info(),
        &ctx.accounts.collateral_vault.to_account_info(),
        &ctx.accounts.trader.to_account_info(),
        &ctx.accounts.token_program.to_account_info(),
        amount,
    )?;
    position.collateral_usd = add_u64(position.collateral_usd, amount)?;
    settle_borrow(position, market, vault, config, &sinks, now)?;
    sync_locked(position, market, vault)?;

    emit!(CollateralAdded {
        trader: ctx.accounts.trader.key(),
        market_id: market.market_id,
        side: position.side,
        amount,
        timestamp: now,
    });
    Ok(())
}
