//! Zwangs-Abrechnung im Settlement (permissionless, Kapitel 1 §6.4): Position zum
//! Settlement-Preis schließen — kein Impact, keine Close-Fee, keine Penalty.
//! PnL auf die Reserve gedeckelt (K4), Verlust aus dem Collateral, darüber hinaus
//! Insurance dann Vault (Bad-Debt-Wasserfall wie liquidate). Rent an den Trader.
use anchor_lang::prelude::*;
use anchor_lang::AccountsClose;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::{BadDebtIncurred, PositionSettled};
use crate::state::{Config, LpVault, Market, Position};
use crate::utils::margin::pnl;
use crate::utils::math::{add_u64, sub_u64, to_i64, to_u64};
use crate::utils::transfer::usdc_from_vault;
use crate::utils::vault::{re_mark, sync_locked};

#[derive(Accounts)]
pub struct ForceSettlePosition<'info> {
    #[account(mut)]
    pub keeper: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, constraint = !config.paused @ PerpError::Paused)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [LP_VAULT_SEED], bump = lp_vault.bump)]
    pub lp_vault: Box<Account<'info, LpVault>>,
    #[account(
        mut,
        seeds = [MARKET_SEED, &market.market_id.to_le_bytes()],
        bump = market.bump,
        constraint = market.status == STATUS_SETTLEMENT @ PerpError::NotInSettlement,
    )]
    pub market: Box<Account<'info, Market>>,
    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), position_owner.key().as_ref(), &[position.side]],
        bump = position.bump,
        constraint = position.owner == position_owner.key() @ PerpError::NotAuthorized,
    )]
    pub position: Box<Account<'info, Position>>,
    /// CHECK: Rent-Empfänger; Identität über position.owner erzwungen.
    #[account(mut)]
    pub position_owner: UncheckedAccount<'info>,
    #[account(address = config.usdc_mint @ PerpError::InvalidParam)]
    pub usdc_mint: Box<Account<'info, Mint>>,
    #[account(
        init_if_needed,
        payer = keeper,
        associated_token::mint = usdc_mint,
        associated_token::authority = position_owner,
    )]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    #[account(mut, address = lp_vault.collateral_vault @ PerpError::InvalidParam)]
    pub collateral_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, address = lp_vault.liquidity_vault @ PerpError::InvalidParam)]
    pub liquidity_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, address = lp_vault.insurance_vault @ PerpError::InvalidParam)]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub(crate) fn handler(ctx: Context<ForceSettlePosition>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let vault = &mut ctx.accounts.lp_vault;
    let market = &mut ctx.accounts.market;
    let position = &mut ctx.accounts.position;
    require!(position.size_units > 0, PerpError::NotLiquidatable);

    let lp_vault_info = vault.to_account_info();
    let collateral_vault = ctx.accounts.collateral_vault.to_account_info();
    let liquidity_vault = ctx.accounts.liquidity_vault.to_account_info();
    let insurance_vault = ctx.accounts.insurance_vault.to_account_info();
    let token_program = ctx.accounts.token_program.to_account_info();
    let bump = vault.bump;

    let price = market.settlement_price;
    let side = position.side;
    let raw_pnl = pnl(side, position.size_units, position.cost_usd, price)?;
    let capped = raw_pnl.min(position.locked_usd as i128);
    let loss = if capped < 0 { to_u64((-capped) as u128)? } else { 0 };
    let gain = if capped > 0 { to_u64(capped as u128)? } else { 0 };
    let collateral = position.collateral_usd;

    // Verlust: aus dem Collateral in den Vault; Rest = Bad Debt → Insurance, dann Vault (Event).
    let covered = loss.min(collateral);
    if covered > 0 {
        usdc_from_vault(&collateral_vault, &liquidity_vault, &lp_vault_info, bump, &token_program, covered)?;
        vault.owned_liquidity_usd = add_u64(vault.owned_liquidity_usd, covered)?;
    }
    let shortfall = sub_u64(loss, covered)?;
    if shortfall > 0 {
        let from_insurance = shortfall.min(vault.insurance_usd);
        if from_insurance > 0 {
            usdc_from_vault(&insurance_vault, &liquidity_vault, &lp_vault_info, bump, &token_program, from_insurance)?;
            vault.insurance_usd = sub_u64(vault.insurance_usd, from_insurance)?;
            vault.owned_liquidity_usd = add_u64(vault.owned_liquidity_usd, from_insurance)?;
        }
        emit!(BadDebtIncurred { market_id: market.market_id, shortfall, covered_by_insurance: from_insurance, timestamp: now });
    }
    // Gewinn: liquidity → collateral-Topf, dann alles an den Trader.
    if gain > 0 {
        require!(vault.owned_liquidity_usd >= gain, PerpError::VaultInsolvent);
        usdc_from_vault(&liquidity_vault, &collateral_vault, &lp_vault_info, bump, &token_program, gain)?;
        vault.owned_liquidity_usd = sub_u64(vault.owned_liquidity_usd, gain)?;
    }
    let payout = add_u64(sub_u64(collateral, covered)?, gain)?;
    usdc_from_vault(&collateral_vault, &ctx.accounts.owner_usdc.to_account_info(), &lp_vault_info, bump, &token_program, payout)?;

    let size_units = position.size_units;
    if side == SIDE_LONG {
        market.long_units = sub_u64(market.long_units, position.size_units)?;
        market.long_cost_usd = sub_u64(market.long_cost_usd, position.cost_usd)?;
    } else {
        market.short_units = sub_u64(market.short_units, position.size_units)?;
        market.short_cost_usd = sub_u64(market.short_cost_usd, position.cost_usd)?;
    }
    position.size_units = 0;
    position.cost_usd = 0;
    position.collateral_usd = 0;
    sync_locked(position, market, vault)?;
    re_mark(market, vault, price)?;

    emit!(PositionSettled {
        trader: ctx.accounts.position_owner.key(),
        market_id: market.market_id,
        side,
        size_units,
        settlement_price: price,
        pnl: to_i64(capped)?,
        payout,
        timestamp: now,
    });
    position.close(ctx.accounts.position_owner.to_account_info())?;
    Ok(())
}
