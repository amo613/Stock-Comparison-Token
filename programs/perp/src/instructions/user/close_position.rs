//! Close/Decrease (Kapitel 1 §2.4): Impact gegen den Trader, PnL geclampt auf
//! die Reserve (K4), Close-Fee, Zahlungsflüsse über collateral/liquidity,
//! Voll-Close schließt das Konto (Rent → Trader).
use anchor_lang::prelude::*;
use anchor_lang::AccountsClose;
use anchor_spl::token::{Token, TokenAccount};

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::PositionClosed;
use crate::state::{Config, LpVault, Market, Position};
use crate::utils::fees::{pay_fee, settle_borrow, FeeSinks};
use crate::utils::margin::{exec_price, impact_bps, pnl};
use crate::utils::math::{add_u64, bps_ceil, mul_div_floor, notional_ceil, notional_floor, sub_u64, to_i64, to_u64};
use crate::utils::transfer::usdc_from_vault;
use crate::utils::vault::{re_mark, require_fresh, require_trading_session, sync_locked};

#[derive(Accounts)]
pub struct ClosePosition<'info> {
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

pub(crate) fn handler(ctx: Context<ClosePosition>, size_to_close: u64, price_limit: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let config = &ctx.accounts.config;
    let vault = &mut ctx.accounts.lp_vault;
    let market = &mut ctx.accounts.market;
    let position = &mut ctx.accounts.position;

    require!(market.status == STATUS_ACTIVE || market.status == STATUS_REDUCE_ONLY, PerpError::MarketNotActive);
    require_trading_session(market)?;
    require_fresh(market, now, market.max_index_age_close_sec)?;

    let size_c = if size_to_close == 0 { position.size_units } else { size_to_close };
    require!(size_c > 0 && size_c <= position.size_units, PerpError::CloseTooLarge);
    let full = size_c == position.size_units;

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
    let settled = settle_borrow(position, market, vault, config, &sinks, now)?;
    require!(!settled.exhausted, PerpError::UseLiquidation);

    // Impact GEGEN den Trader: Long-Close drückt, Short-Close hebt.
    let side = position.side;
    let long = side == SIDE_LONG;
    let notional_idx = notional_ceil(size_c, market.index_price)?;
    let impact = impact_bps(market, notional_idx)?;
    let px = exec_price(market.index_price, impact, !long)?;
    if long {
        require!(px >= price_limit, PerpError::PriceLimitExceeded);
    } else {
        require!(px <= price_limit, PerpError::PriceLimitExceeded);
    }

    // Anteilige Basis (AB), Voll-Close nimmt exakte Restwerte (keine Rundungsleichen).
    let (cost_c, coll_c, locked_c) = if full {
        (position.cost_usd, position.collateral_usd, position.locked_usd)
    } else {
        (
            mul_div_floor(position.cost_usd, size_c as u128, position.size_units as u128)?,
            mul_div_floor(position.collateral_usd, size_c as u128, position.size_units as u128)?,
            mul_div_floor(position.locked_usd, size_c as u128, position.size_units as u128)?,
        )
    };
    if !full {
        require!(sub_u64(position.cost_usd, cost_c)? >= market.min_position_usd, PerpError::RemainderTooSmall);
    }

    // PnL zum Exec-Preis, Payout-Cap auf die anteilige Reserve.
    let raw_pnl = pnl(side, size_c, cost_c, px)?;
    let capped = raw_pnl.min(locked_c as i128);
    let exec_notional = if long { notional_floor(size_c, px)? } else { notional_ceil(size_c, px)? };
    let close_fee = bps_ceil(exec_notional, market.close_fee_bps)?;

    let loss = if capped < 0 { to_u64((-capped) as u128)? } else { 0 };
    let gain = if capped > 0 { to_u64(capped as u128)? } else { 0 };
    // Verlust + Fee müssen aus dem anteiligen Collateral bezahlbar sein — sonst
    // ist die Position (bei Voll-Close) unter Wasser ⇒ Liquidation, bei Teil-Close
    // muss der Trader mehr schließen oder Collateral nachschießen.
    let owed = add_u64(loss, close_fee)?;
    if owed > coll_c {
        return Err(if full { error!(PerpError::UseLiquidation) } else { error!(PerpError::InsufficientMargin) });
    }
    let payout = sub_u64(coll_c, owed)?;

    // Flüsse: Verlust collateral→liquidity (owned += L); Gewinn liquidity→Trader (owned −= G);
    // Fee per Split; Rest-Collateral-Anteil → Trader.
    if loss > 0 {
        usdc_from_vault(sinks.source, sinks.liquidity, sinks.lp_vault, sinks.lp_vault_bump, sinks.token_program, loss)?;
        vault.owned_liquidity_usd = add_u64(vault.owned_liquidity_usd, loss)?;
    }
    if gain > 0 {
        require!(vault.owned_liquidity_usd >= gain, PerpError::VaultInsolvent);
        usdc_from_vault(sinks.liquidity, &ctx.accounts.trader_usdc.to_account_info(), sinks.lp_vault, sinks.lp_vault_bump, sinks.token_program, gain)?;
        vault.owned_liquidity_usd = sub_u64(vault.owned_liquidity_usd, gain)?;
    }
    position.collateral_usd = sub_u64(position.collateral_usd, coll_c)?;
    pay_fee(&sinks, vault, config, close_fee)?;
    usdc_from_vault(sinks.source, &ctx.accounts.trader_usdc.to_account_info(), sinks.lp_vault, sinks.lp_vault_bump, sinks.token_program, payout)?;

    // State + Aggregate.
    position.size_units = sub_u64(position.size_units, size_c)?;
    position.cost_usd = sub_u64(position.cost_usd, cost_c)?;
    if long {
        market.long_units = sub_u64(market.long_units, size_c)?;
        market.long_cost_usd = sub_u64(market.long_cost_usd, cost_c)?;
    } else {
        market.short_units = sub_u64(market.short_units, size_c)?;
        market.short_cost_usd = sub_u64(market.short_cost_usd, cost_c)?;
    }
    sync_locked(position, market, vault)?;
    let index_price = market.index_price;
    re_mark(market, vault, index_price)?;

    emit!(PositionClosed {
        trader: ctx.accounts.trader.key(),
        market_id: market.market_id,
        side,
        size_closed: size_c,
        exec_price: px,
        pnl: to_i64(capped)?,
        borrow_paid: settled.paid,
        fee: close_fee,
        payout: add_u64(payout, gain)?,
        timestamp: now,
    });

    if position.size_units == 0 {
        position.close(ctx.accounts.trader.to_account_info())?;
    }
    Ok(())
}
