use anchor_lang::prelude::*;

#[event]
pub struct ConfigInitialized {
    pub admin: Pubkey,
    pub usdc_mint: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct ConfigUpdated {
    pub admin: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct AdminTransferred {
    pub old: Pubkey,
    pub new: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct LpVaultInitialized {
    pub lp_vault: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct MarketCreated {
    pub market_id: u16,
    pub market_type: u8,
    pub timestamp: i64,
}

#[event]
pub struct MarketParamsUpdated {
    pub market_id: u16,
    pub timestamp: i64,
}

#[event]
pub struct MarketStatusChanged {
    pub market_id: u16,
    pub old: u8,
    pub new: u8,
    pub timestamp: i64,
}

#[event]
pub struct MarketHalted {
    pub market_id: u16,
    pub price_attempted: u64,
    pub anchor_price: u64,
    pub timestamp: i64,
}

#[event]
pub struct IndicesPublished {
    pub count: u8,
    pub timestamp: i64,
}

/// Kapitel 3 Regel 9: Earnings-Override gesetzt (initial_margin_bps 0 = aufgehoben).
#[event]
pub struct LeverageOverrideSet {
    pub market_id: u16,
    pub initial_margin_bps: u16,
    pub until_ts: i64,
    pub timestamp: i64,
}

#[event]
pub struct LpDeposited {
    pub depositor: Pubkey,
    pub amount: u64,
    pub shares: u64,
    pub nav_per_share_e6: u64,
    pub unlock_ts: i64,
    pub timestamp: i64,
}

#[event]
pub struct LpWithdrawn {
    pub owner: Pubkey,
    pub shares: u64,
    pub payout: u64,
    pub fees_claimed: u64,
    pub nav_per_share_e6: u64,
    pub timestamp: i64,
}

#[event]
pub struct LpFeesClaimed {
    pub owner: Pubkey,
    pub amount: u64,
    pub timestamp: i64,
}

#[event]
pub struct PositionOpened {
    pub trader: Pubkey,
    pub market_id: u16,
    pub side: u8,
    pub size_delta: u64,
    pub exec_price: u64,
    pub cost_delta: u64,
    pub collateral: u64,
    pub fee: u64,
    pub impact_bps: u16,
    pub is_increase: bool,
    pub timestamp: i64,
}

#[event]
pub struct PositionClosed {
    pub trader: Pubkey,
    pub market_id: u16,
    pub side: u8,
    pub size_closed: u64,
    pub exec_price: u64,
    pub pnl: i64,
    pub borrow_paid: u64,
    pub fee: u64,
    pub payout: u64,
    pub timestamp: i64,
}

#[event]
pub struct CollateralAdded {
    pub trader: Pubkey,
    pub market_id: u16,
    pub side: u8,
    pub amount: u64,
    pub timestamp: i64,
}

#[event]
pub struct CollateralRemoved {
    pub trader: Pubkey,
    pub market_id: u16,
    pub side: u8,
    pub amount: u64,
    pub timestamp: i64,
}

#[event]
pub struct PositionLiquidated {
    pub trader: Pubkey,
    pub liquidator: Pubkey,
    pub market_id: u16,
    pub side: u8,
    pub size_units: u64,
    pub index_price: u64,
    pub pnl: i64,
    pub equity: i64,
    pub penalty: u64,
    pub keeper_reward: u64,
    pub payout_trader: u64,
    pub timestamp: i64,
}

#[event]
pub struct BadDebtIncurred {
    pub market_id: u16,
    pub shortfall: u64,
    pub covered_by_insurance: u64,
    pub timestamp: i64,
}

#[event]
pub struct SettlementInitiated {
    pub market_id: u16,
    pub settlement_price: u64,
    pub timestamp: i64,
}

#[event]
pub struct PositionSettled {
    pub trader: Pubkey,
    pub market_id: u16,
    pub side: u8,
    pub size_units: u64,
    pub settlement_price: u64,
    pub pnl: i64,
    pub payout: u64,
    pub timestamp: i64,
}
