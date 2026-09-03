//! USDC-Flüsse (klassisches SPL-Token): Nutzer → Vault (Signer) und Vault → X
//! (LpVault-PDA signiert). Null-Beträge sind No-ops.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Transfer};

use crate::constants::LP_VAULT_SEED;

pub fn usdc_from_user<'info>(
    from: &AccountInfo<'info>,
    to: &AccountInfo<'info>,
    authority: &AccountInfo<'info>,
    token_program: &AccountInfo<'info>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    token::transfer(
        CpiContext::new(
            *token_program.key,
            Transfer { from: from.clone(), to: to.clone(), authority: authority.clone() },
        ),
        amount,
    )
}

pub fn usdc_from_vault<'info>(
    from: &AccountInfo<'info>,
    to: &AccountInfo<'info>,
    lp_vault: &AccountInfo<'info>,
    lp_vault_bump: u8,
    token_program: &AccountInfo<'info>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let seeds: &[&[&[u8]]] = &[&[LP_VAULT_SEED, &[lp_vault_bump]]];
    token::transfer(
        CpiContext::new_with_signer(
            *token_program.key,
            Transfer { from: from.clone(), to: to.clone(), authority: lp_vault.clone() },
            seeds,
        ),
        amount,
    )
}
