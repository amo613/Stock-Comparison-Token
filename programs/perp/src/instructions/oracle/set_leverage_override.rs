//! Earnings-Override (Kapitel 3 Regel 9): der Publisher darf je Markt eine temporär
//! höhere Initial Margin für Opens setzen — Hebel NUR senken, nie heben; Bestands-
//! positionen bleiben unangetastet (kein Zwangs-Deleverage, E2). `initial_margin_bps = 0`
//! hebt das Override auf; abgelaufene Overrides ignoriert `initial_margin_bps()` von selbst.
use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::PerpError;
use crate::events::LeverageOverrideSet;
use crate::state::{Config, Market};

#[derive(Accounts)]
pub struct SetLeverageOverride<'info> {
    pub oracle_authority: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = oracle_authority @ PerpError::NotAuthorized)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [MARKET_SEED, &market.market_id.to_le_bytes()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

pub(crate) fn handler(ctx: Context<SetLeverageOverride>, initial_margin_bps: u16, until_ts: i64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &mut ctx.accounts.market;
    if initial_margin_bps == 0 {
        require!(until_ts == 0, PerpError::InvalidParam);
    } else {
        // Nur senkend: mindestens die RTH-Margin (der niedrigste Satz), höchstens 100 %.
        require!(initial_margin_bps >= m.initial_margin_rth_bps, PerpError::InvalidParam);
        require!(initial_margin_bps as u128 <= BPS, PerpError::InvalidParam);
        require!(until_ts > now, PerpError::InvalidParam);
    }
    m.override_initial_margin_bps = initial_margin_bps;
    m.override_until_ts = until_ts;
    emit!(LeverageOverrideSet { market_id: m.market_id, initial_margin_bps, until_ts, timestamp: now });
    Ok(())
}
