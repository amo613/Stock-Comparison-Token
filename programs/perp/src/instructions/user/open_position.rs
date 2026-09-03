//! Open ODER Increase (Kapitel 1 §2.4): Frische-Gate, Session (E1), Borrow-
//! Settle, Impact gegen den Trader, Fee-Split, Initial Margin je Session,
//! Reserve (K4), OI-/Vault-Caps, Re-Mark.
use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::PositionOpened;
use crate::state::{Config, LpVault, Market, Position};
use crate::utils::fees::{pay_fee, settle_borrow, FeeSinks};
use crate::utils::margin::{equity, exec_price, impact_bps, initial_margin_required, pnl};
use crate::utils::math::{add_u64, bps_ceil, notional_ceil, notional_floor, sub_u64};
use crate::utils::transfer::usdc_from_user;
use crate::utils::vault::{check_caps, re_mark, require_fresh, require_trading_session, sync_locked};

#[derive(Accounts)]
#[instruction(side: u8)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, constraint = !config.paused @ PerpError::Paused)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [LP_VAULT_SEED], bump = lp_vault.bump)]
    pub lp_vault: Box<Account<'info, LpVault>>,
    #[account(mut, seeds = [MARKET_SEED, &market.market_id.to_le_bytes()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(
        init_if_needed,
        payer = trader,
        space = Position::LEN,
        seeds = [POSITION_SEED, market.key().as_ref(), trader.key().as_ref(), &[side]],
        bump,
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
    pub system_program: Program<'info, System>,
}

pub(crate) fn handler(ctx: Context<OpenPosition>, side: u8, size_units: u64, collateral_usdc: u64, price_limit: u64) -> Result<()> {
    require!(side == SIDE_LONG || side == SIDE_SHORT, PerpError::InvalidSide);
    require!(size_units > 0, PerpError::InvalidParam);
    let now = Clock::get()?.unix_timestamp;
    let config = &ctx.accounts.config;
    let vault = &mut ctx.accounts.lp_vault;
    let market = &mut ctx.accounts.market;
    let position = &mut ctx.accounts.position;

    require!(market.status == STATUS_ACTIVE, PerpError::MarketNotActive);
    require_trading_session(market)?;
    require_fresh(market, now, market.max_index_age_open_sec)?;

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

    let is_increase = position.size_units > 0;
    if is_increase {
        require!(position.side == side && position.owner == ctx.accounts.trader.key(), PerpError::InvalidSide);
        let s = settle_borrow(position, market, vault, config, &sinks, now)?;
        require!(!s.exhausted, PerpError::CollateralExhausted);
    } else {
        position.owner = ctx.accounts.trader.key();
        position.market = market.key();
        position.side = side;
        position.bump = ctx.bumps.position;
        position.opened_ts = now;
        position.last_ts = now;
        // Neue Position startet auf dem aktuellen Index — vorher akkruieren.
        crate::utils::borrow::accrue_market(market, vault, now)?;
        position.borrow_snapshot = market.cum_borrow_index;
    }

    // Impact + Exec-Preis gegen den Trader (§4.2), Slippage-Schutz.
    let notional_idx = notional_ceil(size_units, market.index_price)?;
    let impact = impact_bps(market, notional_idx)?;
    let long = side == SIDE_LONG;
    let px = exec_price(market.index_price, impact, long)?;
    if long {
        require!(px <= price_limit, PerpError::PriceLimitExceeded);
    } else {
        require!(px >= price_limit, PerpError::PriceLimitExceeded);
    }
    // Kostenbasis: Long AUF (Trader zahlt), Short AB (Guthaben des Traders) — §5.1.
    let cost_delta = if long { notional_ceil(size_units, px)? } else { notional_floor(size_units, px)? };
    // Kapitel 3: Open-Fee-Floor 0,10 USDC (Spam-Untergrenze).
    let open_fee = bps_ceil(cost_delta, market.open_fee_bps)?.max(OPEN_FEE_FLOOR_USD);

    // Collateral rein, Fee raus (Split), Rest bleibt Margin.
    usdc_from_user(
        &ctx.accounts.trader_usdc.to_account_info(),
        &ctx.accounts.collateral_vault.to_account_info(),
        &ctx.accounts.trader.to_account_info(),
        &ctx.accounts.token_program.to_account_info(),
        collateral_usdc,
    )?;
    let gross_collateral = add_u64(position.collateral_usd, collateral_usdc)?;
    position.collateral_usd = sub_u64(gross_collateral, open_fee).map_err(|_| error!(PerpError::FeeExceedsCollateral))?;
    pay_fee(&sinks, vault, config, open_fee)?;

    position.size_units = add_u64(position.size_units, size_units)?;
    position.cost_usd = add_u64(position.cost_usd, cost_delta)?;

    // Initial Margin je Session, Größen-Guards.
    let eq = equity(position.collateral_usd, pnl(side, position.size_units, position.cost_usd, market.index_price)?);
    require!(eq >= initial_margin_required(market, position.cost_usd, now)? as i128, PerpError::InsufficientMargin);
    require!(position.cost_usd >= market.min_position_usd, PerpError::PositionTooSmall);
    require!(position.cost_usd <= market.max_position_usd, PerpError::PositionTooLarge);
    require!(position.collateral_usd >= market.min_collateral_usd, PerpError::CollateralTooSmall);

    // Aggregate, Reserve, Caps, Re-Mark.
    if long {
        market.long_units = add_u64(market.long_units, size_units)?;
        market.long_cost_usd = add_u64(market.long_cost_usd, cost_delta)?;
    } else {
        market.short_units = add_u64(market.short_units, size_units)?;
        market.short_cost_usd = add_u64(market.short_cost_usd, cost_delta)?;
    }
    sync_locked(position, market, vault)?;
    check_caps(market, vault, side)?;
    let index_price = market.index_price;
    re_mark(market, vault, index_price)?;

    emit!(PositionOpened {
        trader: ctx.accounts.trader.key(),
        market_id: market.market_id,
        side,
        size_delta: size_units,
        exec_price: px,
        cost_delta,
        collateral: position.collateral_usd,
        fee: open_fee,
        impact_bps: impact,
        is_increase,
        timestamp: now,
    });
    Ok(())
}
