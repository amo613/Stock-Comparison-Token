// Perp-Programm-Client (Anchor 1.x): Programm-ID, PDAs, Skalen und Enums —
// EINE Quelle für Worker (Publisher), Web (Trading-UI), Scripts (Bootstrap)
// und die LiteSVM-Tests. IDL/Typen kommen aus `anchor build` (npm run perp:sync-idl).
// CJS-Paket: Default-Import + Destrukturierung, damit Node-ESM (tsx), Vite und
// Webpack dieselben Symbole sehen (Named-Imports scheitern unter tsx am CJS-Lexer).
import anchor, { type Program as ProgramType } from '@anchor-lang/core';
import { Keypair, PublicKey, type Connection } from '@solana/web3.js';
import idl from './idl.json' with { type: 'json' };
import type { Perp } from './types.ts';

const { AnchorProvider, BN, Program, Wallet } = anchor;

export const PERP_PROGRAM_ID = new PublicKey(idl.address);
export const PERP_IDL = idl;

/** Kapitel 1 §0: EINE Skala 1e6 für Preis, Größe und USDC. */
export const E6 = 1_000_000n;
export const BPS = 10_000n;

export const SIDE = { LONG: 1, SHORT: 2 } as const;
export const MARKET_STATUS = { ACTIVE: 0, REDUCE_ONLY: 1, PAUSED: 2, SETTLEMENT: 3 } as const;
export const SESSION = { RTH: 0, OFF_HOURS: 1, CLOSED: 2, HALTED: 3 } as const;
export const MARKET_TYPE = { index: 1, convergence: 2, pre_ipo: 3 } as const;

const seed = (s: string) => Buffer.from(s);
const pda = (seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, PERP_PROGRAM_ID)[0];

export const configPda = () => pda([seed('config')]);
export const lpVaultPda = () => pda([seed('lp_vault')]);
export const liquidityVaultPda = () => pda([seed('vault_liquidity')]);
export const collateralVaultPda = () => pda([seed('vault_collateral')]);
export const insuranceVaultPda = () => pda([seed('vault_insurance')]);
export const feeVaultPda = () => pda([seed('vault_fees')]);
export const lpPositionPda = (owner: PublicKey) => pda([seed('lp_position'), owner.toBuffer()]);
export const marketPda = (marketId: number) => {
  const id = Buffer.alloc(2);
  id.writeUInt16LE(marketId);
  return pda([seed('market'), id]);
};
export const positionPda = (market: PublicKey, owner: PublicKey, side: number) =>
  pda([seed('position'), market.toBuffer(), owner.toBuffer(), Buffer.from([side])]);

/** Dezimalzahl → Fixed-Point e6 (bigint), kaufmännisch gerundet. */
export const toE6 = (n: number): bigint => BigInt(Math.round(n * 1e6));
export const fromE6 = (v: bigint | { toString(): string }): number => Number(BigInt(v.toString())) / 1e6;
/** bigint/number → Anchor-BN (u64/i64/u128 in Instruktions-Args). */
export const bn = (v: bigint | number) => new BN(v.toString());
export const big = (v: { toString(): string }): bigint => BigInt(v.toString());

/** Symbol als [u8;12], NUL-gepolstert (nur Anzeige/Logs on-chain). */
export const symbolBytes = (symbol: string): number[] => {
  const out = new Array<number>(12).fill(0);
  Buffer.from(symbol, 'utf8').subarray(0, 12).forEach((b, i) => (out[i] = b));
  return out;
};

export type PerpProgram = ProgramType<Perp>;

/**
 * Programm-Client. Der Wallet signiert nur, wenn der Aufrufer selbst Transaktionen
 * baut — `.rpc()`/`sendAndConfirm` werden NIE benutzt (Polling-Regel, DEPLOY.md).
 */
export const createPerpProgram = (connection: Connection, signer?: Keypair): PerpProgram => {
  const provider = new AnchorProvider(connection, new Wallet(signer ?? Keypair.generate()), {
    commitment: 'confirmed',
  });
  return new Program(idl as Perp, provider) as PerpProgram;
};
