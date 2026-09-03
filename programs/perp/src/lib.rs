//! fairwert `perp` — Peer-to-Pool-Perps auf tokenisierte Aktien, cash-settled in
//! USDC (PERP-CONCEPT.md Kapitel 1, geändert durch E1–E9 und K1–K7).
//! Konventionen wie creator-market-v2: eine Datei je Instruktion, manuelle
//! LEN-Blöcke, checked-Math, require!-Guards, Events mit timestamp.
use anchor_lang::prelude::*;

declare_id!("AnAtru5XHKkauLQj2zgFxX9X26UK8wgFtj3eX1g7DQR1");

pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;
pub mod utils;

// Glob-Re-Exports sind Pflicht: #[program] erwartet die von #[derive(Accounts)]
// generierten `__client_accounts_*`-Module am Crate-Root. Die `handler`-Funktionen
// sind pub(crate), damit die Globs keine öffentliche Mehrdeutigkeit erzeugen.
pub use instructions::admin::accept_admin::*;
pub use instructions::admin::create_market::*;
pub use instructions::admin::init_config::*;
pub use instructions::admin::init_lp_vault::*;
pub use instructions::admin::initiate_settlement::*;
pub use instructions::admin::set_market_status::*;
pub use instructions::admin::update_config::*;
pub use instructions::admin::update_market_params::*;
pub use instructions::keeper::force_settle_position::*;
pub use instructions::keeper::liquidate::*;
pub use instructions::oracle::publish_index::*;
pub use instructions::oracle::set_leverage_override::*;
pub use instructions::user::add_collateral::*;
pub use instructions::user::claim_lp_fees::*;
pub use instructions::user::close_position::*;
pub use instructions::user::deposit_lp::*;
pub use instructions::user::open_position::*;
pub use instructions::user::remove_collateral::*;
pub use instructions::user::withdraw_lp::*;
use state::{IndexUpdate, LpVaultParams, MarketParams};

#[program]
pub mod perp {
    use super::*;

    // ---- Admin -----------------------------------------------------------
    pub fn init_config(ctx: Context<InitConfig>, protocol_fee_share_bps: u16, insurance_fee_share_bps: u16) -> Result<()> {
        instructions::admin::init_config::handler(ctx, protocol_fee_share_bps, insurance_fee_share_bps)
    }

    pub fn init_lp_vault(ctx: Context<InitLpVault>, params: LpVaultParams) -> Result<()> {
        instructions::admin::init_lp_vault::handler(ctx, params)
    }

    pub fn create_market(ctx: Context<CreateMarket>, market_id: u16, symbol: [u8; 12], market_type: u8, params: MarketParams) -> Result<()> {
        instructions::admin::create_market::handler(ctx, market_id, symbol, market_type, params)
    }

    pub fn update_market_params(ctx: Context<UpdateMarketParams>, params: MarketParams) -> Result<()> {
        instructions::admin::update_market_params::handler(ctx, params)
    }

    pub fn set_market_status(ctx: Context<SetMarketStatus>, status: u8) -> Result<()> {
        instructions::admin::set_market_status::handler(ctx, status)
    }

    pub fn update_config(
        ctx: Context<UpdateConfig>,
        oracle_authority: Option<Pubkey>,
        keeper_authority: Option<Pubkey>,
        treasury_usdc: Option<Pubkey>,
        paused: Option<bool>,
        pending_admin: Option<Pubkey>,
    ) -> Result<()> {
        instructions::admin::update_config::handler(ctx, oracle_authority, keeper_authority, treasury_usdc, paused, pending_admin)
    }

    pub fn accept_admin(ctx: Context<AcceptAdmin>) -> Result<()> {
        instructions::admin::accept_admin::handler(ctx)
    }

    /// Markt zum Settlement-Preis einfrieren (Kapitel 1 §6.4) — danach nur noch force_settle_position.
    pub fn initiate_settlement(ctx: Context<InitiateSettlement>, settlement_price: u64) -> Result<()> {
        instructions::admin::initiate_settlement::handler(ctx, settlement_price)
    }

    // ---- Oracle ----------------------------------------------------------
    pub fn publish_index<'info>(ctx: Context<'info, PublishIndex<'info>>, updates: Vec<IndexUpdate>) -> Result<()> {
        instructions::oracle::publish_index::handler(ctx, updates)
    }

    /// Kapitel 3 Regel 9: Earnings-Override (Initial Margin für Opens anheben, befristet; 0/0 = aufheben).
    pub fn set_leverage_override(ctx: Context<SetLeverageOverride>, initial_margin_bps: u16, until_ts: i64) -> Result<()> {
        instructions::oracle::set_leverage_override::handler(ctx, initial_margin_bps, until_ts)
    }

    // ---- LP --------------------------------------------------------------
    pub fn deposit_lp(ctx: Context<DepositLp>, amount: u64, min_shares_out: u64) -> Result<()> {
        instructions::user::deposit_lp::handler(ctx, amount, min_shares_out)
    }

    pub fn withdraw_lp(ctx: Context<WithdrawLp>, shares: u64, min_amount_out: u64) -> Result<()> {
        instructions::user::withdraw_lp::handler(ctx, shares, min_amount_out)
    }

    pub fn claim_lp_fees(ctx: Context<ClaimLpFees>) -> Result<()> {
        instructions::user::claim_lp_fees::handler(ctx)
    }

    // ---- Trader ----------------------------------------------------------
    pub fn open_position(ctx: Context<OpenPosition>, side: u8, size_units: u64, collateral_usdc: u64, price_limit: u64) -> Result<()> {
        instructions::user::open_position::handler(ctx, side, size_units, collateral_usdc, price_limit)
    }

    pub fn close_position(ctx: Context<ClosePosition>, size_to_close: u64, price_limit: u64) -> Result<()> {
        instructions::user::close_position::handler(ctx, size_to_close, price_limit)
    }

    pub fn add_collateral(ctx: Context<AddCollateral>, amount: u64) -> Result<()> {
        instructions::user::add_collateral::handler(ctx, amount)
    }

    pub fn remove_collateral(ctx: Context<RemoveCollateral>, amount: u64) -> Result<()> {
        instructions::user::remove_collateral::handler(ctx, amount)
    }

    // ---- Keeper (permissionless) ----------------------------------------
    pub fn liquidate(ctx: Context<Liquidate>) -> Result<()> {
        instructions::keeper::liquidate::handler(ctx)
    }

    pub fn force_settle_position(ctx: Context<ForceSettlePosition>) -> Result<()> {
        instructions::keeper::force_settle_position::handler(ctx)
    }
}
