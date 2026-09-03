//! Permissionless Liquidation (Kapitel 1 §2.5): Frische-Gate, Session (E1),
//! Equity < Maintenance ⇒ Voll-Close zum Index OHNE Impact, Penalty aus der
//! Rest-Equity (30 % Keeper / 70 % Versicherungsfonds), Bad-Debt-Wasserfall
//! Margin → Insurance → Vault (K3), Rent zurück an den Trader.
use anchor_lang::prelude::*;
use anchor_lang::AccountsClose;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::{BadDebtIncurred, PositionLiquidated};
use crate::state::{Config, LpVault, Market, Position};
use crate::utils::fees::{settle_borrow, FeeSinks};
use crate::utils::margin::{maintenance_required, pnl};
use crate::utils::math::{add_u64, bps_ceil, bps_floor, notional_ceil, sub_u64, to_i64, to_u64};
use crate::utils::transfer::usdc_from_vault;
use crate::utils::vault::{re_mark, require_fresh, require_trading_session, sync_locked};

#[derive(Accounts)]
pub struct Liquidate<'info> {
    #[account(mut)]
    pub liquidator: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, constraint = !config.paused @ PerpError::Paused)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [LP_VAULT_SEED], bump = lp_vault.bump)]
    pub lp_vault: Box<Account<'info, LpVault>>,
    #[account(
        mut,
        seeds = [MARKET_SEED, &market.market_id.to_le_bytes()],
        bump = market.bump,
        constraint = market.status != STATUS_SETTLEMENT @ PerpError::MarketInSettlement,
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
        payer = liquidator,
        associated_token::mint = usdc_mint,
        associated_token::authority = position_owner,
    )]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = liquidator_usdc.mint == config.usdc_mint @ PerpError::InvalidParam,
        constraint = liquidator_usdc.owner == liquidator.key() @ PerpError::NotAuthorized,
    )]
    pub liquidator_usdc: Box<Account<'info, TokenAccount>>,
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
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub(crate) fn handler(ctx: Context<Liquidate>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let config = &ctx.accounts.config;
    let vault = &mut ctx.accounts.lp_vault;
    let market = &mut ctx.accounts.market;
    let position = &mut ctx.accounts.position;

    // Liquidation zu totem Preis ist die SK-Hynix-Falle; zu ist zu (E1).
    require_trading_session(market)?;
    require_fresh(market, now, market.max_index_age_close_sec)?;
    require!(position.size_units > 0, PerpError::NotLiquidatable);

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
    settle_borrow(position, market, vault, config, &sinks, now)?;

    let price = market.index_price;
    let side = position.side;
    let raw_pnl = pnl(side, position.size_units, position.cost_usd, price)?;
    let eq = position.collateral_usd as i128 + raw_pnl;
    let maint = maintenance_required(market, position.size_units, price)?;
    require!(eq < maint as i128, PerpError::NotLiquidatable);

    // Voll-Close zum Index ohne Impact; PnL auf die Reserve geclampt.
    let capped = raw_pnl.min(position.locked_usd as i128);
    let loss = if capped < 0 { to_u64((-capped) as u128)? } else { 0 };
    let gain = if capped > 0 { to_u64(capped as u128)? } else { 0 };
    let collateral = position.collateral_usd;

    // Verlust: soweit gedeckt aus dem Collateral in den Vault; Rest = Bad Debt →
    // Insurance zahlt an den Vault, was sie hat; der Rest trägt der Vault (Event).
    let covered = loss.min(collateral);
    if covered > 0 {
        usdc_from_vault(sinks.source, sinks.liquidity, sinks.lp_vault, sinks.lp_vault_bump, sinks.token_program, covered)?;
        vault.owned_liquidity_usd = add_u64(vault.owned_liquidity_usd, covered)?;
    }
    let shortfall = sub_u64(loss, covered)?;
    if shortfall > 0 {
        let from_insurance = shortfall.min(vault.insurance_usd);
        if from_insurance > 0 {
            usdc_from_vault(sinks.insurance, sinks.liquidity, sinks.lp_vault, sinks.lp_vault_bump, sinks.token_program, from_insurance)?;
            vault.insurance_usd = sub_u64(vault.insurance_usd, from_insurance)?;
            vault.owned_liquidity_usd = add_u64(vault.owned_liquidity_usd, from_insurance)?;
        }
        emit!(BadDebtIncurred { market_id: market.market_id, shortfall, covered_by_insurance: from_insurance, timestamp: now });
    }
    // Gewinn (selten: Equity < Maintenance trotz positivem PnL) liquidity → collateral-Topf.
    if gain > 0 {
        require!(vault.owned_liquidity_usd >= gain, PerpError::VaultInsolvent);
        usdc_from_vault(sinks.liquidity, sinks.source, sinks.lp_vault, sinks.lp_vault_bump, sinks.token_program, gain)?;
        vault.owned_liquidity_usd = sub_u64(vault.owned_liquidity_usd, gain)?;
    }

    // Rest-Equity im Collateral-Topf: Penalty (gedeckelt auf Rest), Split Keeper/Insurance, Rest an Trader.
    let equity_pos = add_u64(sub_u64(collateral, covered)?, gain)?;
    let penalty = bps_ceil(notional_ceil(position.size_units, price)?, market.liq_fee_bps)?.min(equity_pos);
    // Kapitel 3: Keeper-Anteil mit Floor 1 USDC (Dust-Liquidationen bleiben wirtschaftlich), nie über die Penalty.
    let keeper_reward = bps_floor(penalty, market.liq_keeper_share_bps)?.max(KEEPER_FLOOR_USD).min(penalty);
    let to_insurance = sub_u64(penalty, keeper_reward)?;
    let payout_trader = sub_u64(equity_pos, penalty)?;
    usdc_from_vault(sinks.source, &ctx.accounts.liquidator_usdc.to_account_info(), sinks.lp_vault, sinks.lp_vault_bump, sinks.token_program, keeper_reward)?;
    usdc_from_vault(sinks.source, sinks.insurance, sinks.lp_vault, sinks.lp_vault_bump, sinks.token_program, to_insurance)?;
    vault.insurance_usd = add_u64(vault.insurance_usd, to_insurance)?;
    usdc_from_vault(sinks.source, &ctx.accounts.owner_usdc.to_account_info(), sinks.lp_vault, sinks.lp_vault_bump, sinks.token_program, payout_trader)?;
    vault.cum_fees_usd = vault.cum_fees_usd.saturating_add(penalty);

    // Aggregate, Reserve, Re-Mark, Konto schließen (Rent → Trader).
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

    emit!(PositionLiquidated {
        trader: ctx.accounts.position_owner.key(),
        liquidator: ctx.accounts.liquidator.key(),
        market_id: market.market_id,
        side,
        size_units,
        index_price: price,
        pnl: to_i64(capped)?,
        equity: to_i64(eq)?,
        penalty,
        keeper_reward,
        payout_trader,
        timestamp: now,
    });
    position.close(ctx.accounts.position_owner.to_account_info())?;
    Ok(())
}
