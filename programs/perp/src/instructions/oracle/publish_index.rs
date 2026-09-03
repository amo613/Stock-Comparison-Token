//! Der Herzschlag (Kapitel 1 §2.2 + Kapitel 2 §1.2 Härtung): Batch-Publish über
//! remaining_accounts. Je Update: seq strikt +1, publish_time monoton + Skew,
//! Band je Update (Gap-Staging durch den Worker), Drift-Circuit-Breaker (Auto-
//! Halt), Borrow-Accrual, Re-Mark. Ein Update außerhalb des Bands lässt die Tx
//! scheitern — der Publisher validiert lokal gegen dieselben Gates.
use anchor_lang::prelude::*;
use anchor_lang::AccountsExit;

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::{IndicesPublished, MarketHalted};
use crate::state::{Config, IndexUpdate, LpVault, Market};
use crate::utils::borrow::accrue_market;
use crate::utils::vault::re_mark;

#[derive(Accounts)]
pub struct PublishIndex<'info> {
    pub oracle_authority: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        constraint = config.oracle_authority == oracle_authority.key() @ PerpError::NotAuthorized,
        constraint = !config.paused @ PerpError::Paused,
    )]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [LP_VAULT_SEED], bump = lp_vault.bump)]
    pub lp_vault: Account<'info, LpVault>,
    // remaining_accounts[i] = Market zu updates[i] (mut)
}

fn abs_diff(a: u64, b: u64) -> u128 {
    if a >= b { (a - b) as u128 } else { (b - a) as u128 }
}

pub(crate) fn handler<'info>(ctx: Context<'info, PublishIndex<'info>>, updates: Vec<IndexUpdate>) -> Result<()> {
    require!(!updates.is_empty() && updates.len() <= 24, PerpError::InvalidParam);
    require!(ctx.remaining_accounts.len() == updates.len(), PerpError::AccountCountMismatch);
    let now = Clock::get()?.unix_timestamp;
    let vault = &mut ctx.accounts.lp_vault;

    for (i, u) in updates.iter().enumerate() {
        let info = &ctx.remaining_accounts[i];
        let mut market = Account::<Market>::try_from(info)?;
        require!(market.market_id == u.market_id, PerpError::MarketMismatch);
        require!(u.price > 0, PerpError::InvalidPrice);
        require!(u.seq == market.seq.checked_add(1).ok_or(PerpError::MathOverflow)?, PerpError::BadSequence);
        require!(
            u.publish_time >= market.publish_time && u.publish_time <= now + MAX_PUBLISH_SKEW_SEC,
            PerpError::BadPublishTime
        );
        require!(u.session <= SESSION_HALTED, PerpError::InvalidParam);

        // Band je Publish — der Worker steppt echte Gaps (Gap-Staging), ein Einzel-Print kommt nie durch.
        if market.index_price > 0 {
            require!(
                abs_diff(u.price, market.index_price) * BPS <= (market.index_price as u128) * (market.max_index_change_bps as u128),
                PerpError::IndexBandExceeded
            );
        }

        // Drift-Circuit-Breaker (On-Chain-LULD): kumulierte Bewegung je Fenster ⇒ Auto-Halt statt Preisannahme.
        if market.drift_anchor_ts == 0 || now - market.drift_anchor_ts > market.drift_window_sec as i64 {
            market.drift_anchor_price = u.price;
            market.drift_anchor_ts = now;
        } else if market.drift_anchor_price > 0
            && abs_diff(u.price, market.drift_anchor_price) * BPS
                > (market.drift_anchor_price as u128) * (market.drift_limit_bps as u128)
        {
            if market.status == STATUS_ACTIVE || market.status == STATUS_REDUCE_ONLY {
                market.status = STATUS_PAUSED;
            }
            emit!(MarketHalted { market_id: market.market_id, price_attempted: u.price, anchor_price: market.drift_anchor_price, timestamp: now });
            market.exit(&crate::ID)?;
            continue;
        }

        accrue_market(&mut market, vault, now)?;
        market.index_price = u.price;
        market.index_ts = now;
        market.publish_time = u.publish_time;
        market.seq = u.seq;
        market.session = u.session;
        market.quality = u.quality;
        re_mark(&mut market, vault, u.price)?;
        market.exit(&crate::ID)?;
    }

    emit!(IndicesPublished { count: updates.len() as u8, timestamp: now });
    Ok(())
}
