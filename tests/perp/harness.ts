// LiteSVM-Harness: das gebaute Programm (target/deploy/perp.so) läuft in-process
// mit deterministischer Uhr — kein Validator. Transaktionen werden mit web3.js v1
// gebaut/signiert (Anchor-Client) und für LiteSVM (kit-Format) adaptiert.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ACCOUNT_SIZE,
  AccountLayout,
  MINT_SIZE,
  MintLayout,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import type { Address, Lamports } from '@solana/kit';
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  type TransactionInstruction,
} from '@solana/web3.js';
import { FailedTransactionMetadata, LiteSVM } from 'litesvm';
import { PERP_IDL, PERP_PROGRAM_ID, big, bn, createPerpProgram, type PerpProgram } from '../../packages/shared/src/perp/program.ts';

export { big, bn };

const SO_PATH = fileURLToPath(new URL('../../target/deploy/perp.so', import.meta.url));
const addr = (k: PublicKey) => k.toBase58() as Address;

/** Fixed-Point-Helfer wie im Programm (utils/math.rs) — für erwartete Werte in Tests. */
export const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;
export const floorDiv = (a: bigint, b: bigint) => a / b;

export const START_TS = 1_800_000_000; // feste Uhr, unabhängig von der Wanduhr

export class Harness {
  readonly svm: LiteSVM;
  readonly payer: Keypair;
  readonly program: PerpProgram;
  readonly usdcMint: Keypair;

  constructor() {
    if (!existsSync(SO_PATH)) {
      throw new Error(`Programm nicht gebaut: ${SO_PATH} fehlt — erst \`anchor build\` (DEPLOY.md)`);
    }
    this.svm = new LiteSVM();
    this.svm.addProgramFromFile(addr(PERP_PROGRAM_ID), SO_PATH);
    this.payer = Keypair.generate();
    this.airdrop(this.payer.publicKey, 1_000);
    // Provider ohne Netz: der Client baut nur Instruktionen, gesendet wird über LiteSVM.
    this.program = createPerpProgram(new Connection('http://127.0.0.1:8899'), this.payer);
    this.setClock(START_TS);
    this.usdcMint = Keypair.generate();
    const mintData = Buffer.alloc(MINT_SIZE);
    MintLayout.encode(
      {
        mintAuthorityOption: 1,
        mintAuthority: this.payer.publicKey,
        supply: 0n,
        decimals: 6,
        isInitialized: true,
        freezeAuthorityOption: 0,
        freezeAuthority: PublicKey.default,
      },
      mintData,
    );
    this.setAccount(this.usdcMint.publicKey, MINT_SIZE, TOKEN_PROGRAM_ID, mintData);
  }

  now(): number {
    return Number(this.svm.getClock().unixTimestamp);
  }

  setClock(unixTs: number) {
    const clock = this.svm.getClock();
    clock.unixTimestamp = BigInt(unixTs);
    this.svm.setClock(clock);
  }

  warp(seconds: number) {
    this.setClock(this.now() + seconds);
  }

  airdrop(to: PublicKey, sol: number) {
    this.svm.airdrop(addr(to), BigInt(Math.round(sol * LAMPORTS_PER_SOL)) as Lamports);
  }

  private setAccount(address: PublicKey, size: number, owner: PublicKey, data: Buffer) {
    this.svm.setAccount({
      address: addr(address),
      lamports: this.svm.minimumBalanceForRentExemption(BigInt(size)) as Lamports,
      data: new Uint8Array(data),
      programAddress: addr(owner),
      executable: false,
      space: BigInt(size),
    });
  }

  /** Neuer Nutzer mit SOL + USDC-Token-Account (Adresse = ATA, damit auch Liquidationen ihn finden). */
  user(usdc: number): { keypair: Keypair; usdc: PublicKey } {
    const keypair = Keypair.generate();
    this.airdrop(keypair.publicKey, 10);
    return { keypair, usdc: this.tokenAccount(keypair.publicKey, BigInt(usdc) * 1_000_000n) };
  }

  tokenAccount(owner: PublicKey, amount: bigint): PublicKey {
    const address = getAssociatedTokenAddressSync(this.usdcMint.publicKey, owner, true);
    const data = Buffer.alloc(ACCOUNT_SIZE);
    AccountLayout.encode(
      {
        mint: this.usdcMint.publicKey,
        owner,
        amount,
        delegateOption: 0,
        delegate: PublicKey.default,
        state: 1,
        isNativeOption: 0,
        isNative: 0n,
        delegatedAmount: 0n,
        closeAuthorityOption: 0,
        closeAuthority: PublicKey.default,
      },
      data,
    );
    this.setAccount(address, ACCOUNT_SIZE, TOKEN_PROGRAM_ID, data);
    return address;
  }

  tokenBalance(tokenAccount: PublicKey): bigint {
    const acc = this.svm.getAccount(addr(tokenAccount));
    if (!acc.exists) return 0n;
    return AccountLayout.decode(Buffer.from(acc.data)).amount;
  }

  exists(address: PublicKey): boolean {
    const acc = this.svm.getAccount(addr(address));
    return acc.exists && acc.data.length > 0 && acc.lamports > 0n;
  }

  /** Dekodiertes Programm-Konto (Anchor-Coder, camelCase-Felder). */
  account<T = Record<string, unknown>>(name: string, address: PublicKey): T {
    const acc = this.svm.getAccount(addr(address));
    if (!acc.exists) throw new Error(`${name} ${address.toBase58()} existiert nicht`);
    return this.program.coder.accounts.decode(name, Buffer.from(acc.data)) as T;
  }

  /** Alle Konten eines Typs (Discriminator-Filter) — für Invarianten über Σ Positionen. */
  accountsOf<T = Record<string, unknown>>(name: string): T[] {
    const entry = PERP_IDL.accounts.find((a) => a.name.toLowerCase() === name.toLowerCase());
    if (!entry) throw new Error(`unbekannter Account-Typ ${name}`);
    const want = Buffer.from(entry.discriminator);
    return this.svm
      .getProgramAccounts(addr(PERP_PROGRAM_ID))
      .filter((a) => Buffer.from(a.data.subarray(0, 8)).equals(want))
      .map((a) => this.program.coder.accounts.decode(name, Buffer.from(a.data)) as T);
  }

  /** Signiert (erster Signer zahlt) und führt aus; wirft mit Logs bei Fehler. Liefert die Logs. */
  send(ixs: TransactionInstruction[], signers: [Keypair, ...Keypair[]]): string[] {
    this.svm.expireBlockhash(); // frischer Blockhash ⇒ identische Ixs sind keine Duplikate
    const tx = new Transaction();
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), ...ixs);
    tx.recentBlockhash = this.svm.latestBlockhash();
    tx.feePayer = signers[0].publicKey;
    tx.sign(...signers);
    const kitTx = {
      messageBytes: new Uint8Array(tx.serializeMessage()),
      signatures: Object.fromEntries(
        tx.signatures.map((s) => [s.publicKey.toBase58(), s.signature ? new Uint8Array(s.signature) : null]),
      ),
    };
    const result = this.svm.sendTransaction(kitTx as never);
    if (result instanceof FailedTransactionMetadata) {
      throw new Error(`tx failed: ${result.err()}\n${result.meta().logs().join('\n')}`);
    }
    return result.logs();
  }

  /** Erwartet einen Anchor-Fehler mit genau diesem Namen (aus den Logs). */
  expectError(code: string, run: () => unknown) {
    try {
      run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes(`Error Code: ${code}.`)) return;
      throw new Error(`erwartet ${code}, bekommen:\n${msg}`);
    }
    throw new Error(`erwartet Fehler ${code}, aber die Transaktion war erfolgreich`);
  }
}
