use anchor_lang::prelude::*;

#[error_code]
pub enum PerpError {
    #[msg("Not authorized")]
    NotAuthorized,
    #[msg("Protocol is paused")]
    Paused,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Invalid parameter")]
    InvalidParam,
    #[msg("Invalid side (1 = long, 2 = short)")]
    InvalidSide,
    #[msg("Invalid price")]
    InvalidPrice,
    #[msg("Market is not active")]
    MarketNotActive,
    #[msg("Market is in settlement")]
    MarketInSettlement,
    #[msg("Exchange session is closed — no trading, no liquidation (E1)")]
    SessionClosed,
    #[msg("Index is stale")]
    IndexStale,
    #[msg("Index update exceeds the per-publish band")]
    IndexBandExceeded,
    #[msg("Publish sequence must increase by exactly one")]
    BadSequence,
    #[msg("publish_time went backwards or is in the future")]
    BadPublishTime,
    #[msg("Drift circuit breaker tripped — market halted")]
    DriftBreaker,
    #[msg("Price impact exceeds the market cap")]
    ImpactTooLarge,
    #[msg("Execution price exceeds the price limit")]
    PriceLimitExceeded,
    #[msg("Fee exceeds collateral")]
    FeeExceedsCollateral,
    #[msg("Collateral exhausted by borrow fees — position is liquidatable")]
    CollateralExhausted,
    #[msg("Insufficient initial margin")]
    InsufficientMargin,
    #[msg("Position below minimum size")]
    PositionTooSmall,
    #[msg("Position above maximum size")]
    PositionTooLarge,
    #[msg("Collateral below minimum")]
    CollateralTooSmall,
    #[msg("Open interest cap for this side reached")]
    OiCapExceeded,
    #[msg("Vault utilization cap reached")]
    VaultUtilizationFull,
    #[msg("Remainder after partial close would be below minimum size")]
    RemainderTooSmall,
    #[msg("Close would exceed position size")]
    CloseTooLarge,
    #[msg("Position is underwater — use liquidation")]
    UseLiquidation,
    #[msg("Position is not liquidatable")]
    NotLiquidatable,
    #[msg("Vault is insolvent — LP operations blocked")]
    VaultInsolvent,
    #[msg("Deposit below minimum")]
    DepositTooSmall,
    #[msg("Slippage: fewer shares than min_shares_out")]
    SharesBelowMinimum,
    #[msg("Slippage: payout below min_amount_out")]
    PayoutBelowMinimum,
    #[msg("LP position is still locked")]
    LpLocked,
    #[msg("Not enough shares")]
    InsufficientShares,
    #[msg("Insufficient free liquidity for this withdrawal")]
    InsufficientFreeLiquidity,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("Market must be published at least once before activation")]
    NeverPublished,
    #[msg("Market id in update does not match account")]
    MarketMismatch,
    #[msg("Wrong number of market accounts for the updates")]
    AccountCountMismatch,
    #[msg("Net skew cap for this market reached")]
    SkewCapExceeded,
    #[msg("Market is not in settlement")]
    NotInSettlement,
}
