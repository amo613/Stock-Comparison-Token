// Perp-Programm-Client (Anchor 1.x): Programm-ID, PDAs und Programm-Instanz —
// EINE Quelle für Worker (Publisher/Keeper), Web-Server (Tx bauen), Scripts
// (Bootstrap) und die LiteSVM-Tests. Nur serverseitig importieren; Konstanten für
// Client-Komponenten liegen in `constants.ts` (hier re-exportiert).
// IDL/Typen kommen aus `anchor build` (npm run perp:sync-idl).
import * as anchorModule from '@anchor-lang/core';
import type { Program as ProgramType } from '@anchor-lang/core';
import { Keypair, PublicKey, type Connection } from '@solana/web3.js';
import { PERP_IDL } from './constants.ts';
import type { Perp } from './types.ts';

export * from './constants.ts';

// ponytail: @anchor-lang/core hat keine `exports`-Map — Node-ESM (tsx, Vitest) lädt den
// CJS-Build (`main`) und liefert ihn nur als `default` (= module.exports, Named-Imports
// scheitern am CJS-Lexer), Webpack nimmt den ESM-Build (`module`) mit Named Exports und
// ohne `Wallet`. Beide Formen auflösen; Next lädt das Paket serverseitig nativ
// (`serverExternalPackages`), damit `Wallet` da ist. Upgrade: sobald das Paket eine
// `exports`-Map hat, Named-Imports.
type AnchorModule = typeof anchorModule;
const anchor: AnchorModule = (anchorModule as AnchorModule & { default?: AnchorModule }).default ?? anchorModule;
const { AnchorProvider, BN, BorshCoder, EventParser, Program, Wallet, convertIdlToCamelCase } = anchor;

export const PERP_PROGRAM_ID = new PublicKey(PERP_IDL.address);

/** Dekodiertes Programm-Event aus Tx-Logs (`Program data:`-Zeilen) — Namen/Felder camelCase wie beim Program-Client. */
export interface PerpEvent {
  name: string;
  data: Record<string, unknown>;
}

// Der Program-Client konvertiert die IDL nach camelCase (positionOpened, sizeDelta); der
// Event-Parser muss dieselbe Sicht haben, sonst passen weder Namen noch Felder.
let _eventParser: InstanceType<typeof EventParser> | undefined;
export const parsePerpEvents = (logs: string[]): PerpEvent[] => {
  _eventParser ??= new EventParser(PERP_PROGRAM_ID, new BorshCoder(convertIdlToCamelCase(PERP_IDL as Perp)));
  return [..._eventParser.parseLogs(logs)].map((e) => ({ name: e.name, data: e.data as Record<string, unknown> }));
};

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

/** bigint/number → Anchor-BN (u64/i64/u128 in Instruktions-Args). */
export const bn = (v: bigint | number) => new BN(v.toString());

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
  return new Program(PERP_IDL as Perp, provider) as PerpProgram;
};
