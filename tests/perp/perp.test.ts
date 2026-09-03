// End-to-End-Tests des Perp-Programms in LiteSVM (E6: jeder Durchgang hinterlässt
// Tests). Ein Zustand, sequenzielle Schritte wie im echten Leben: Bootstrap →
// Oracle-Gates → LP → Trades → Liquidation → LP-Auszahlung. Nach jedem Schritt
// die Solvenz-Invarianten aus Kapitel 1 §5.3. Erwartete Zahlen sind von Hand
// aus den Formeln in Kapitel 1 §4/§5 gerechnet (siehe Kommentare).
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { PublicKey, SystemProgram, type Keypair } from '@solana/web3.js';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  MARKET_STATUS,
  MARKET_TYPE,
  SESSION,
  SIDE,
  collateralVaultPda,
  configPda,
  feeVaultPda,
  insuranceVaultPda,
  liquidityVaultPda,
  lpPositionPda,
  lpVaultPda,
  marketPda,
  positionPda,
  symbolBytes,
} from '../../packages/shared/src/perp/program.ts';
import { e6ToDecimal } from '../../packages/shared/src/perp/constants.ts';
import { fillsFromLogs } from '../../packages/shared/src/perp/fills.ts';
import { FEE_SPLIT, MARKET_PARAMS, VAULT_PARAMS } from '../../packages/shared/src/perp/params.ts';
import { Harness, big, bn, ceilDiv, floorDiv } from './harness.ts';

type N = { toString(): string };
interface LpVaultAcc {
  ownedLiquidityUsd: N;
  totalLockedUsd: N;
  tradersPnlCache: N;
  totalShares: N;
  feePoolUsd: N;
  accFeePerShare: N;
  insuranceUsd: N;
  cumFeesUsd: N;
}
interface MarketAcc {
  status: number;
  session: number;
  overrideInitialMarginBps: number;
  overrideUntilTs: N;
  indexPrice: N;
  indexTs: N;
  seq: N;
  longUnits: N;
  longCostUsd: N;
  shortUnits: N;
  shortCostUsd: N;
  lockedUsd: N;
  markedPnl: N;
  driftAnchorPrice: N;
}
interface PositionAcc {
  owner: PublicKey;
  side: number;
  sizeUnits: N;
  costUsd: N;
  collateralUsd: N;
  lockedUsd: N;
}
interface LpPositionAcc {
  shares: N;
  principalUsd: N;
  unlockTs: N;
  feesClaimedUsd: N;
}
type User = { keypair: Keypair; usdc: PublicKey };

const USD = 1_000_000n;
const MARKET = 1;
const M1 = MARKET_PARAMS.index;
const market = marketPda(MARKET);

let h: Harness;
let treasury: PublicKey;
let lp1: User;
let lp2: User;
let trader: User;
let trader2: User;
let trader3: User;
let keeper: User;

const vaultAcc = () => h.account<LpVaultAcc>('lpVault', lpVaultPda());
const marketAcc = () => h.account<MarketAcc>('market', market);
const positionOf = (u: User, side: number) => positionPda(market, u.keypair.publicKey, side);

const vaultAccounts = () => ({
  collateralVault: collateralVaultPda(),
  liquidityVault: liquidityVaultPda(),
  feeVault: feeVaultPda(),
  insuranceVault: insuranceVaultPda(),
  treasuryUsdc: treasury,
  tokenProgram: TOKEN_PROGRAM_ID,
});

interface Update {
  price: bigint;
  seq: bigint;
  session?: number;
  quality?: number;
  publishTime?: number;
}
const publish = async (u: Update, signer = h.payer) => {
  const ix = await h.program.methods
    .publishIndex([
      {
        marketId: MARKET,
        price: bn(u.price),
        publishTime: bn(u.publishTime ?? h.now()),
        seq: bn(u.seq),
        session: u.session ?? SESSION.RTH,
        quality: u.quality ?? 0,
      },
    ])
    .accountsStrict({ oracleAuthority: signer.publicKey, config: configPda(), lpVault: lpVaultPda() })
    .remainingAccounts([{ pubkey: market, isSigner: false, isWritable: true }])
    .instruction();
  return () => h.send([ix], [signer]);
};

const setStatus = async (status: number) => {
  const ix = await h.program.methods
    .setMarketStatus(status)
    .accountsStrict({ admin: h.payer.publicKey, config: configPda(), market })
    .instruction();
  return () => h.send([ix], [h.payer]);
};

const setOverride = async (bps: number, untilTs: number, signer = h.payer) => {
  const ix = await h.program.methods
    .setLeverageOverride(bps, bn(untilTs))
    .accountsStrict({ oracleAuthority: signer.publicKey, config: configPda(), market })
    .instruction();
  return () => h.send([ix], [signer]);
};

const depositLp = async (u: User, amount: bigint, minShares = 0n) => {
  const ix = await h.program.methods
    .depositLp(bn(amount), bn(minShares))
    .accountsStrict({
      depositor: u.keypair.publicKey,
      config: configPda(),
      lpVault: lpVaultPda(),
      lpPosition: lpPositionPda(u.keypair.publicKey),
      liquidityVault: liquidityVaultPda(),
      feeVault: feeVaultPda(),
      depositorUsdc: u.usdc,
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  return () => h.send([ix], [u.keypair]);
};

const withdrawLp = async (u: User, shares: bigint, minOut = 0n) => {
  const ix = await h.program.methods
    .withdrawLp(bn(shares), bn(minOut))
    .accountsStrict({
      owner: u.keypair.publicKey,
      config: configPda(),
      lpVault: lpVaultPda(),
      lpPosition: lpPositionPda(u.keypair.publicKey),
      liquidityVault: liquidityVaultPda(),
      feeVault: feeVaultPda(),
      ownerUsdc: u.usdc,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
  return () => h.send([ix], [u.keypair]);
};

const claimFees = async (u: User) => {
  const ix = await h.program.methods
    .claimLpFees()
    .accountsStrict({
      owner: u.keypair.publicKey,
      config: configPda(),
      lpVault: lpVaultPda(),
      lpPosition: lpPositionPda(u.keypair.publicKey),
      feeVault: feeVaultPda(),
      ownerUsdc: u.usdc,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
  return () => h.send([ix], [u.keypair]);
};

const open = async (u: User, side: number, size: bigint, collateral: bigint, limit: bigint) => {
  const ix = await h.program.methods
    .openPosition(side, bn(size), bn(collateral), bn(limit))
    .accountsStrict({
      trader: u.keypair.publicKey,
      config: configPda(),
      lpVault: lpVaultPda(),
      market,
      position: positionOf(u, side),
      traderUsdc: u.usdc,
      ...vaultAccounts(),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  return () => h.send([ix], [u.keypair]);
};

const close = async (u: User, side: number, size: bigint, limit: bigint) => {
  const ix = await h.program.methods
    .closePosition(bn(size), bn(limit))
    .accountsStrict({
      trader: u.keypair.publicKey,
      config: configPda(),
      lpVault: lpVaultPda(),
      market,
      position: positionOf(u, side),
      traderUsdc: u.usdc,
      ...vaultAccounts(),
    })
    .instruction();
  return () => h.send([ix], [u.keypair]);
};

const addCollateral = async (u: User, side: number, amount: bigint) => {
  const ix = await h.program.methods
    .addCollateral(bn(amount))
    .accountsStrict({
      trader: u.keypair.publicKey,
      config: configPda(),
      lpVault: lpVaultPda(),
      market,
      position: positionOf(u, side),
      traderUsdc: u.usdc,
      ...vaultAccounts(),
    })
    .instruction();
  return () => h.send([ix], [u.keypair]);
};

const liquidate = async (k: User, victim: User, side: number) => {
  const ix = await h.program.methods
    .liquidate()
    .accountsStrict({
      liquidator: k.keypair.publicKey,
      config: configPda(),
      lpVault: lpVaultPda(),
      market,
      position: positionOf(victim, side),
      positionOwner: victim.keypair.publicKey,
      usdcMint: h.usdcMint.publicKey,
      ownerUsdc: victim.usdc,
      liquidatorUsdc: k.usdc,
      ...vaultAccounts(),
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  return () => h.send([ix], [k.keypair]);
};

const initiateSettlement = async (price: bigint) => {
  const ix = await h.program.methods
    .initiateSettlement(bn(price))
    .accountsStrict({ admin: h.payer.publicKey, config: configPda(), market })
    .instruction();
  return () => h.send([ix], [h.payer]);
};

const forceSettle = async (k: User, victim: User, side: number) => {
  const ix = await h.program.methods
    .forceSettlePosition()
    .accountsStrict({
      keeper: k.keypair.publicKey,
      config: configPda(),
      lpVault: lpVaultPda(),
      market,
      position: positionOf(victim, side),
      positionOwner: victim.keypair.publicKey,
      usdcMint: h.usdcMint.publicKey,
      ownerUsdc: victim.usdc,
      collateralVault: collateralVaultPda(),
      liquidityVault: liquidityVaultPda(),
      insuranceVault: insuranceVaultPda(),
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  return () => h.send([ix], [k.keypair]);
};

/** Kapitel 1 §5.3 — nach JEDER Instruktion wahr. */
const assertInvariants = () => {
  const v = vaultAcc();
  expect(h.tokenBalance(liquidityVaultPda())).toBe(big(v.ownedLiquidityUsd));
  expect(h.tokenBalance(feeVaultPda())).toBe(big(v.feePoolUsd));
  expect(h.tokenBalance(insuranceVaultPda())).toBe(big(v.insuranceUsd));
  const positions = h.accountsOf<PositionAcc>('position');
  const markets = h.accountsOf<MarketAcc>('market');
  const sum = <T>(rows: T[], f: (r: T) => N) => rows.reduce((s, r) => s + big(f(r)), 0n);
  expect(h.tokenBalance(collateralVaultPda())).toBe(sum(positions, (p) => p.collateralUsd));
  expect(big(v.totalLockedUsd)).toBe(sum(markets, (m) => m.lockedUsd));
  expect(sum(markets, (m) => m.lockedUsd)).toBe(sum(positions, (p) => p.lockedUsd));
  expect(big(v.tradersPnlCache)).toBe(sum(markets, (m) => m.markedPnl));
};

beforeAll(() => {
  h = new Harness();
  treasury = h.tokenAccount(h.payer.publicKey, 0n);
  lp1 = h.user(100_000);
  lp2 = h.user(100_000);
  trader = h.user(10_000);
  trader2 = h.user(10_000);
  trader3 = h.user(10_000);
  keeper = h.user(100);
});

describe('perp program (LiteSVM)', () => {
  it('bootstrap: config, vault, market (paused until first publish)', async () => {
    const initConfig = await h.program.methods
      .initConfig(FEE_SPLIT.protocolBps, FEE_SPLIT.insuranceBps)
      .accountsStrict({
        admin: h.payer.publicKey,
        config: configPda(),
        usdcMint: h.usdcMint.publicKey,
        treasuryUsdc: treasury,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    const initVault = await h.program.methods
      .initLpVault(VAULT_PARAMS.devnet)
      .accountsStrict({
        admin: h.payer.publicKey,
        config: configPda(),
        lpVault: lpVaultPda(),
        usdcMint: h.usdcMint.publicKey,
        liquidityVault: liquidityVaultPda(),
        collateralVault: collateralVaultPda(),
        insuranceVault: insuranceVaultPda(),
        feeVault: feeVaultPda(),
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    const createMarket = await h.program.methods
      .createMarket(MARKET, symbolBytes('TSLA'), MARKET_TYPE.index, M1)
      .accountsStrict({ admin: h.payer.publicKey, config: configPda(), market, systemProgram: SystemProgram.programId })
      .instruction();
    h.send([initConfig, initVault, createMarket], [h.payer]);

    const m = marketAcc();
    expect(m.status).toBe(MARKET_STATUS.PAUSED);
    expect(m.session).toBe(SESSION.CLOSED);
    expect(big(vaultAcc().totalShares)).toBe(0n);
    // Fremder darf nicht publizieren, Aktivierung vor dem ersten Publish ist verboten.
    h.expectError('NotAuthorized', await publish({ price: 300n * USD, seq: 1n }, lp1.keypair));
    h.expectError('NeverPublished', await setStatus(MARKET_STATUS.ACTIVE));
    h.expectError('InvalidParam', await setStatus(MARKET_STATUS.SETTLEMENT));
  });

  it('oracle gates: seq strict +1, band per publish, publish_time skew, drift breaker halts', async () => {
    (await publish({ price: 300n * USD, seq: 1n }))();
    expect(big(marketAcc().indexPrice)).toBe(300n * USD);
    (await setStatus(MARKET_STATUS.ACTIVE))();
    expect(marketAcc().status).toBe(MARKET_STATUS.ACTIVE);

    h.expectError('BadSequence', await publish({ price: 301n * USD, seq: 1n }));
    h.expectError('BadSequence', await publish({ price: 301n * USD, seq: 3n }));
    h.expectError('IndexBandExceeded', await publish({ price: 400n * USD, seq: 2n })); // +33 % > 7,5 %
    h.expectError('BadPublishTime', await publish({ price: 301n * USD, seq: 2n, publishTime: h.now() + 100 }));
    h.expectError('InvalidPrice', await publish({ price: 0n, seq: 2n }));

    (await publish({ price: 310n * USD, seq: 2n }))(); // +3,3 %: Band ok, Drift ok
    // +6,7 % gegen den Anker 300 innerhalb 5 min ⇒ Auto-Halt: Update übersprungen, Markt pausiert.
    (await publish({ price: 320n * USD, seq: 3n }))();
    let m = marketAcc();
    expect(m.status).toBe(MARKET_STATUS.PAUSED);
    expect(big(m.indexPrice)).toBe(310n * USD);
    expect(big(m.seq)).toBe(2n);

    h.warp(301); // Drift-Fenster vorbei ⇒ neuer Anker
    (await publish({ price: 320n * USD, seq: 3n }))();
    m = marketAcc();
    expect(big(m.indexPrice)).toBe(320n * USD);
    expect(big(m.driftAnchorPrice)).toBe(320n * USD);
    (await setStatus(MARKET_STATUS.ACTIVE))();
    assertInvariants();
  });

  it('LP deposits: first ≥ 100 USDC, shares at NAV, lock from last deposit', async () => {
    h.expectError('DepositTooSmall', await depositLp(lp1, 50n * USD));
    // 100.000 USDC im Vault: OI-Cap 15 % = 15.000, Netto-Skew 7,5 % = 7.500 — die Insurance startet
    // bei 0 (< 1 % TVL ⇒ Vorsichtsmodus, Kapitel 3), also gelten 7.500 / 3.750 für alle Opens unten.
    (await depositLp(lp1, 60_000n * USD))();
    (await depositLp(lp2, 40_000n * USD))();
    const v = vaultAcc();
    expect(big(v.ownedLiquidityUsd)).toBe(100_000n * USD);
    expect(big(v.totalShares)).toBe(100_000n * USD);
    const p1 = h.account<LpPositionAcc>('lpPosition', lpPositionPda(lp1.keypair.publicKey));
    expect(big(p1.shares)).toBe(60_000n * USD);
    expect(Number(p1.unlockTs)).toBe(h.now() + VAULT_PARAMS.devnet.lockSeconds);
    expect(h.tokenBalance(lp1.usdc)).toBe(40_000n * USD);

    h.expectError('LpLocked', await withdrawLp(lp1, 1_000n * USD));
    h.expectError('NothingToClaim', await claimFees(lp1));
    assertInvariants();
  });

  it('open long 5 units @ 320 with 500 USDC: impact, fee split, reserve 3× (hand-computed)', async () => {
    // Slippage-Schutz: Exec-Preis 320,032 liegt über dem Limit 320.
    h.expectError('PriceLimitExceeded', await open(trader, SIDE.LONG, 5n * USD, 500n * USD, 320n * USD));
    // 5x-Grenze RTH: Margin 20 % von 1.600,16 = 320,032 > 250 − Fee.
    h.expectError('InsufficientMargin', await open(trader, SIDE.LONG, 5n * USD, 250n * USD, 321n * USD));
    h.expectError('PositionTooLarge', await open(trader, SIDE.LONG, 10n * USD, 1_000n * USD, 321n * USD)); // 3.200 > 2.500

    const before = vaultAcc();
    const openLogs = (await open(trader, SIDE.LONG, 5n * USD, 500n * USD, 321n * USD))();
    // notional 1.600 ⇒ impact ⌈1.600/20.000⌉ = 1 bp ⇒ px = ⌈320 × 1,0001⌉ = 320,032
    // cost = ⌈5 × 320,032⌉ = 1.600,16 · fee = ⌈1.600,16 × 8 bp⌉ = 1,280128
    // Historie (perp_fill) kommt aus dem Event derselben Tx — dieselben Zahlen.
    expect(fillsFromLogs(openLogs, 'sig-open')).toEqual([
      {
        signature: 'sig-open',
        eventIndex: 0,
        ts: new Date(h.now() * 1000),
        marketId: MARKET,
        owner: trader.keypair.publicKey.toBase58(),
        side: SIDE.LONG,
        kind: 'open',
        sizeUnits: '5.000000',
        price: '320.032000',
        feeUsd: '1.280128',
        pnlUsd: null,
        payoutUsd: null,
      },
    ]);
    const pos = h.account<PositionAcc>('position', positionOf(trader, SIDE.LONG));
    expect(big(pos.sizeUnits)).toBe(5n * USD);
    expect(big(pos.costUsd)).toBe(1_600_160_000n);
    expect(big(pos.collateralUsd)).toBe(500_000_000n - 1_280_128n);
    expect(big(pos.lockedUsd)).toBe((500_000_000n - 1_280_128n) * 3n);
    expect(h.tokenBalance(trader.usdc)).toBe(9_500n * USD);

    // K3: 20 % Treasury (floor), 30 % Insurance (floor), Rest LP-Fee-Topf.
    const after = vaultAcc();
    expect(h.tokenBalance(treasury)).toBe(256_025n);
    expect(big(after.insuranceUsd)).toBe(384_038n);
    expect(big(after.feePoolUsd)).toBe(1_280_128n - 256_025n - 384_038n);
    expect(big(after.totalLockedUsd)).toBe((500_000_000n - 1_280_128n) * 3n);
    expect(big(after.ownedLiquidityUsd)).toBe(big(before.ownedLiquidityUsd));
    // Re-Mark: Long bei Index 320 steht −0,16 USDC (5 × 0,032 Impact) ⇒ Cache negativ ⇒ NAV steigt.
    expect(big(after.tradersPnlCache)).toBe(-160_000n);
    const m = marketAcc();
    expect(big(m.longUnits)).toBe(5n * USD);
    expect(big(m.longCostUsd)).toBe(1_600_160_000n);

    // Kapitel 3: Netto-Skew-Cap 3.750 (halbiert im Vorsichtsmodus). Long 1.600 + 2.400 = 4.000 ⇒ abgelehnt,
    // obwohl OI-Cap (7.500) und Max-Position (2.500) halten.
    h.expectError('SkewCapExceeded', await open(trader2, SIDE.LONG, 7_500_000n, 800n * USD, 321n * USD));
    // Kapitel 3: Open-Fee-Floor 0,10 USDC — 0,05 Einheiten (16 $) zahlen 0,10 statt 0,0128.
    (await open(trader2, SIDE.LONG, 50_000n, 12n * USD, 321n * USD))();
    const tiny = h.account<PositionAcc>('position', positionOf(trader2, SIDE.LONG));
    expect(big(tiny.collateralUsd)).toBe(12n * USD - 100_000n);
    expect(big(tiny.costUsd)).toBe(16_001_600n);
    assertInvariants();
  });

  it('off-hours halves leverage (E1); same-side increase merges', async () => {
    (await publish({ price: 320n * USD, seq: 4n, session: SESSION.OFF_HOURS }))();
    // 50 % von 1.600,16 = 800,08 > 500 − Fee
    h.expectError('InsufficientMargin', await open(trader, SIDE.LONG, 5n * USD, 500n * USD, 321n * USD));
    (await publish({ price: 320n * USD, seq: 5n, session: SESSION.RTH }))();
    (await open(trader, SIDE.LONG, 1n * USD, 100n * USD, 321n * USD))();
    const pos = h.account<PositionAcc>('position', positionOf(trader, SIDE.LONG));
    expect(big(pos.sizeUnits)).toBe(6n * USD);
    expect(big(marketAcc().longUnits)).toBe(6n * USD + 50_000n); // + trader2s Mini-Long
    assertInvariants();
  });

  it('earnings override (Kapitel 3 rule 9): oracle caps opening at 3×, only lowers, clear restores 5×', async () => {
    const until = h.now() + 3600;
    h.expectError('NotAuthorized', await setOverride(3333, until, lp1.keypair));
    h.expectError('InvalidParam', await setOverride(1000, until)); // würde den Hebel über 5× heben
    h.expectError('InvalidParam', await setOverride(3333, h.now())); // schon abgelaufen
    (await setOverride(3333, until))();
    expect(marketAcc().overrideInitialMarginBps).toBe(3333);
    expect(Number(marketAcc().overrideUntilTs)).toBe(until);
    // 1 Einheit @ 320,032 mit 80 USDC: RTH (20 % = 64,01) hielte, das Fenster (33,33 % = 106,67) nicht.
    h.expectError('InsufficientMargin', await open(trader3, SIDE.LONG, 1n * USD, 80n * USD, 321n * USD));
    (await open(trader3, SIDE.LONG, 1n * USD, 120n * USD, 321n * USD))();
    // Aufstocken um 1 Einheit mit 16 USDC: Kosten 640,064 ⇒ 3× verlangt 213,33 > Equity ~135,4 ⇒ abgelehnt …
    h.expectError('InsufficientMargin', await open(trader3, SIDE.LONG, 1n * USD, 16n * USD, 321n * USD));
    (await setOverride(0, 0))(); // … aufgehoben ⇒ 5× (20 % = 128,01) hält wieder
    expect(marketAcc().overrideInitialMarginBps).toBe(0);
    (await open(trader3, SIDE.LONG, 1n * USD, 16n * USD, 321n * USD))();
    expect(big(h.account<PositionAcc>('position', positionOf(trader3, SIDE.LONG)).sizeUnits)).toBe(2n * USD);
    // Wieder glatt, damit die Handzahlen der folgenden Schritte gelten (Bestandspositionen unangetastet, E2).
    (await close(trader3, SIDE.LONG, 0n, 0n))();
    expect(h.exists(positionOf(trader3, SIDE.LONG))).toBe(false);
    expect(big(marketAcc().longUnits)).toBe(6n * USD + 50_000n);
    assertInvariants();
  });

  it('close long after +4.7 %: gain paid from the vault, fee split, account closed', async () => {
    (await publish({ price: 335n * USD, seq: 6n }))();
    const pos = h.account<PositionAcc>('position', positionOf(trader, SIDE.LONG));
    const cost = big(pos.costUsd);
    const coll = big(pos.collateralUsd);
    const traderBefore = h.tokenBalance(trader.usdc);
    const ownedBefore = big(vaultAcc().ownedLiquidityUsd);

    // Long-Close drückt den Preis: 6 Einheiten ⇒ notional 2.010 ⇒ 1 bp ⇒ px = ⌊335 × 0,9999⌋ = 334,9665
    h.expectError('PriceLimitExceeded', await close(trader, SIDE.LONG, 0n, 335n * USD));
    const closeLogs = (await close(trader, SIDE.LONG, 0n, 0n))();
    const px = 334_966_500n;
    const notional = 6n * px; // exakt, keine Rundung bei ganzen Einheiten
    const pnl = notional - cost;
    const fee = ceilDiv(notional * 8n, 10_000n);
    expect(pnl).toBeGreaterThan(0n);
    expect(h.tokenBalance(trader.usdc) - traderBefore).toBe(coll - fee + pnl);
    const [closeFill] = fillsFromLogs(closeLogs, 'sig-close');
    expect(closeFill).toMatchObject({ kind: 'close', sizeUnits: '6.000000', price: e6ToDecimal(px), pnlUsd: e6ToDecimal(pnl), feeUsd: e6ToDecimal(fee), payoutUsd: e6ToDecimal(coll - fee + pnl) });
    expect(big(vaultAcc().ownedLiquidityUsd)).toBe(ownedBefore - pnl);
    expect(h.exists(positionOf(trader, SIDE.LONG))).toBe(false);
    // Übrig bleibt trader2s Mini-Long (0,05 Einheiten, Collateral 11,90 ⇒ Reserve 35,70; PnL @335 = 16,75 − 16,0016)
    const m = marketAcc();
    expect(big(m.longUnits)).toBe(50_000n);
    expect(big(m.lockedUsd)).toBe(35_700_000n);
    expect(big(m.markedPnl)).toBe(16_750_000n - 16_001_600n);
    assertInvariants();
  });

  it('short with loss: partial close pays loss + fee from collateral; borrow fee settles on touch', async () => {
    (await open(trader, SIDE.SHORT, 5n * USD, 500n * USD, 334n * USD))();
    // Short-Open senkt den Preis: px = ⌊335 × 0,9999⌋ = 334,9665 ⇒ cost = ⌊5 × px⌋ (AB, §5.1)
    const pos0 = h.account<PositionAcc>('position', positionOf(trader, SIDE.SHORT));
    expect(big(pos0.costUsd)).toBe(5n * 334_966_500n);
    expect(big(pos0.collateralUsd)).toBe(500_000_000n - ceilDiv(5n * 334_966_500n * 8n, 10_000n));

    h.warp(301); // Drift-Anker läuft ab, Borrow-Fee läuft 301 s
    (await publish({ price: 345n * USD, seq: 7n }))();
    h.expectError('NotLiquidatable', await liquidate(keeper, trader, SIDE.SHORT));
    h.expectError('CloseTooLarge', await close(trader, SIDE.SHORT, 6n * USD, 400n * USD));
    h.expectError('RemainderTooSmall', await close(trader, SIDE.SHORT, 4_999_999n, 400n * USD)); // Rest < 10 USDC

    const feePoolBefore = big(vaultAcc().feePoolUsd);
    const traderBefore = h.tokenBalance(trader.usdc);
    // Auslastung zum Publish-Zeitpunkt: Σ Reserven (Short + trader2s Mini-Long) / owned
    const ownedAtAccrual = big(vaultAcc().ownedLiquidityUsd);
    const lockedAtAccrual = big(vaultAcc().totalLockedUsd);
    (await close(trader, SIDE.SHORT, 2n * USD, 400n * USD))();
    const pos1 = h.account<PositionAcc>('position', positionOf(trader, SIDE.SHORT));
    // Borrow: u = ⌊locked × 10⁴ / owned⌋ bp, Δindex = 301 s × 200 cbps × u × 1e12 / 3,6e13, Fee ⌈cost × Δ / 1e12⌉
    const u = (lockedAtAccrual * 10_000n) / ownedAtAccrual;
    const dIndex = (301n * 200n * u * 1_000_000_000_000n) / 36_000_000_000_000n;
    const borrow = ceilDiv(big(pos0.costUsd) * dIndex, 1_000_000_000_000n);
    expect(borrow).toBeGreaterThan(0n);
    const collAfterBorrow = big(pos0.collateralUsd) - borrow;
    // Short-Close hebt den Preis: px = ⌈345 × 1,0001⌉ = 345,0345; anteilig 2/5 (AB)
    const px = 345_034_500n;
    const costC = floorDiv(big(pos0.costUsd) * 2n, 5n);
    const collC = floorDiv(collAfterBorrow * 2n, 5n);
    const loss = 2n * px - costC;
    const fee = ceilDiv(2n * px * 8n, 10_000n);
    expect(h.tokenBalance(trader.usdc) - traderBefore).toBe(collC - loss - fee);
    expect(big(pos1.sizeUnits)).toBe(3n * USD);
    expect(big(pos1.costUsd)).toBe(big(pos0.costUsd) - costC);
    expect(big(pos1.collateralUsd)).toBe(collAfterBorrow - collC);
    expect(big(vaultAcc().feePoolUsd)).toBeGreaterThan(feePoolBefore); // Borrow + Close-Fee je 50 % an LPs
    assertInvariants();
  });

  it('closed session (E1): no open, no close, no liquidation — collateral top-up still works', async () => {
    (await publish({ price: 345n * USD, seq: 8n, session: SESSION.CLOSED }))();
    h.expectError('SessionClosed', await open(trader2, SIDE.LONG, 1n * USD, 100n * USD, 400n * USD));
    h.expectError('SessionClosed', await close(trader, SIDE.SHORT, 0n, 400n * USD));
    h.expectError('SessionClosed', await liquidate(keeper, trader, SIDE.SHORT));
    const before = big(h.account<PositionAcc>('position', positionOf(trader, SIDE.SHORT)).collateralUsd);
    (await addCollateral(trader, SIDE.SHORT, 50n * USD))();
    // Nachschuss abzüglich der bis hier aufgelaufenen Borrow-Fee (Settle-on-Touch)
    const after = big(h.account<PositionAcc>('position', positionOf(trader, SIDE.SHORT)).collateralUsd);
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThanOrEqual(before + 50n * USD);
    (await publish({ price: 345n * USD, seq: 9n, session: SESSION.RTH }))();
    assertInvariants();
  });

  it('stale index (> 60 s) blocks opens; a fresh publish unblocks', async () => {
    h.warp(61);
    h.expectError('IndexStale', await open(trader2, SIDE.LONG, 1n * USD, 100n * USD, 400n * USD));
    (await publish({ price: 345n * USD, seq: 10n }))();
    assertInvariants();
  });

  it('liquidation with remaining equity: keeper 30 %, insurance 70 %, rest to trader, rent back', async () => {
    // Short 3 Einheiten, cost ≈ 1.004,9, Collateral ≈ 349 (inkl. Nachschuss) ⇒ liquidierbar ab ~430,
    // Rest-Equity bis ~451. Band 7,5 % je Publish, Drift-Fenster 5 min ⇒ treppauf mit Warps.
    for (const [i, p] of [370n, 397n, 425n, 440n].entries()) {
      h.warp(301);
      (await publish({ price: p * USD, seq: 11n + BigInt(i) }))();
    }
    const pos = h.account<PositionAcc>('position', positionOf(trader, SIDE.SHORT));
    const cost = big(pos.costUsd);
    const coll = big(pos.collateralUsd);
    const notional = 3n * 440n * USD;
    const pnl = cost - notional;
    expect(coll + pnl).toBeGreaterThan(0n); // noch Rest-Equity …
    expect(coll + pnl).toBeLessThan(ceilDiv(notional * 500n, 10_000n)); // … aber unter Maintenance 5 %

    const traderBefore = h.tokenBalance(trader.usdc);
    const keeperBefore = h.tokenBalance(keeper.usdc);
    const insuranceBefore = big(vaultAcc().insuranceUsd);
    const ownedBefore = big(vaultAcc().ownedLiquidityUsd);
    const solBefore = h.svm.getBalance(trader.keypair.publicKey.toBase58() as never) ?? 0n;
    const liqLogs = (await liquidate(keeper, trader, SIDE.SHORT))();

    // Borrow-Fee seit dem letzten Touch geht vor der Liquidation vom Collateral ab (klein, > 0)
    const penalty = ceilDiv(notional * 100n, 10_000n); // 1 % vom Notional
    const keeperReward = floorDiv(penalty * 3000n, 10_000n);
    expect(h.tokenBalance(keeper.usdc) - keeperBefore).toBe(keeperReward);
    const [liqFill] = fillsFromLogs(liqLogs, 'sig-liq');
    expect(liqFill).toMatchObject({ kind: 'liquidate', side: SIDE.SHORT, sizeUnits: '3.000000', price: '440.000000', feeUsd: e6ToDecimal(penalty), pnlUsd: e6ToDecimal(pnl) });
    expect(liqFill!.owner).toBe(trader.keypair.publicKey.toBase58());
    const payout = h.tokenBalance(trader.usdc) - traderBefore;
    const equityUpper = coll + pnl - penalty;
    expect(payout).toBeGreaterThan(0n);
    expect(payout).toBeLessThanOrEqual(equityUpper);
    expect(payout).toBeGreaterThan(equityUpper - 1n * USD); // Borrow-Fee < 1 USDC
    expect(big(vaultAcc().insuranceUsd) - insuranceBefore).toBeGreaterThanOrEqual(penalty - keeperReward);
    expect(big(vaultAcc().ownedLiquidityUsd)).toBeGreaterThanOrEqual(ownedBefore - pnl); // Verlust kommt dem Vault zu
    expect(h.exists(positionOf(trader, SIDE.SHORT))).toBe(false);
    expect(h.svm.getBalance(trader.keypair.publicKey.toBase58() as never) ?? 0n).toBeGreaterThan(solBefore); // Rent zurück
    expect(big(marketAcc().shortUnits)).toBe(0n);
    assertInvariants();
  });

  it('bad debt: loss beyond collateral is paid by insurance, then the vault (event, no revert)', async () => {
    (await open(trader2, SIDE.SHORT, 3n * USD, 300n * USD, 439n * USD))();
    // 440 → 473 → 508 → 546: +24 % ohne Keeper ⇒ Verlust ~318 > Collateral ~299
    for (const [i, p] of [473n, 508n, 546n].entries()) {
      h.warp(301);
      (await publish({ price: p * USD, seq: 15n + BigInt(i) }))();
    }
    const pos = h.account<PositionAcc>('position', positionOf(trader2, SIDE.SHORT));
    const loss = 3n * 546n * USD - big(pos.costUsd);
    expect(loss).toBeGreaterThan(big(pos.collateralUsd));
    const shortfallUpper = loss - big(pos.collateralUsd) + 1n * USD;
    const insuranceBefore = big(vaultAcc().insuranceUsd);
    expect(insuranceBefore).toBeGreaterThan(0n);
    const ownedBefore = big(vaultAcc().ownedLiquidityUsd);
    const traderBefore = h.tokenBalance(trader2.usdc);

    const logs = (await liquidate(keeper, trader2, SIDE.SHORT))();
    expect(logs.some((l) => l.includes('Program data:'))).toBe(true); // Events (BadDebtIncurred, PositionLiquidated)
    expect(h.tokenBalance(trader2.usdc)).toBe(traderBefore); // nichts mehr übrig für den Trader
    const insuranceAfter = big(vaultAcc().insuranceUsd);
    expect(insuranceAfter).toBeLessThan(insuranceBefore);
    // Vault bekommt das ganze Collateral + Insurance-Anteil; der ungedeckte Rest ist sein Verlust (kein Revert)
    expect(big(vaultAcc().ownedLiquidityUsd) - ownedBefore).toBeLessThanOrEqual(loss);
    expect(big(vaultAcc().ownedLiquidityUsd) - ownedBefore).toBeGreaterThan(loss - shortfallUpper);
    expect(h.exists(positionOf(trader2, SIDE.SHORT))).toBe(false);
    assertInvariants();
  });

  it('LP: fees claimable any time, withdraw after lock at NAV minus 0.1 % (stays in the vault)', async () => {
    const lp1Before = h.tokenBalance(lp1.usdc);
    const feePoolBefore = big(vaultAcc().feePoolUsd);
    (await claimFees(lp1))();
    const claimed = h.tokenBalance(lp1.usdc) - lp1Before;
    expect(claimed).toBeGreaterThan(0n);
    expect(big(vaultAcc().feePoolUsd)).toBe(feePoolBefore - claimed);
    h.expectError('NothingToClaim', await claimFees(lp1));

    const v = vaultAcc();
    const nav = big(v.ownedLiquidityUsd) - big(v.tradersPnlCache);
    const shares = 60_000n * USD;
    const gross = floorDiv(shares * nav, big(v.totalShares));
    const fee = ceilDiv(gross * 10n, 10_000n);
    h.expectError('PayoutBelowMinimum', await withdrawLp(lp1, shares, gross));
    const before = h.tokenBalance(lp1.usdc);
    (await withdrawLp(lp1, shares, gross - fee))();
    expect(h.tokenBalance(lp1.usdc) - before).toBe(gross - fee);
    expect(big(vaultAcc().ownedLiquidityUsd)).toBe(big(v.ownedLiquidityUsd) - (gross - fee));
    expect(big(vaultAcc().totalShares)).toBe(40_000n * USD);
    expect(h.exists(lpPositionPda(lp1.keypair.publicKey))).toBe(true);
    expect(big(h.account<LpPositionAcc>('lpPosition', lpPositionPda(lp1.keypair.publicKey)).shares)).toBe(0n);
    h.expectError('InsufficientShares', await withdrawLp(lp2, 40_001n * USD));
    assertInvariants();
  });

  it('settlement (§6.4): admin freezes at a price, trading stops, positions are force-settled without fee or impact', async () => {
    const pos = h.account<PositionAcc>('position', positionOf(trader2, SIDE.LONG));
    (await initiateSettlement(500n * USD))();
    expect(marketAcc().status).toBe(MARKET_STATUS.SETTLEMENT);
    h.expectError('MarketNotActive', await open(trader, SIDE.LONG, 1n * USD, 100n * USD, 600n * USD));
    h.expectError('MarketNotActive', await close(trader2, SIDE.LONG, 0n, 0n));
    h.expectError('MarketInSettlement', await setStatus(MARKET_STATUS.ACTIVE));
    h.expectError('MarketInSettlement', await initiateSettlement(510n * USD));

    const before = h.tokenBalance(trader2.usdc);
    const ownedBefore = big(vaultAcc().ownedLiquidityUsd);
    const settleLogs = (await forceSettle(keeper, trader2, SIDE.LONG))();
    // 0,05 × 500 = 25 gegen Kosten 16,0016 ⇒ +8,9984 (unter der Reserve): kein Impact, keine Fee
    const gain = 25n * USD - big(pos.costUsd);
    expect(h.tokenBalance(trader2.usdc) - before).toBe(big(pos.collateralUsd) + gain);
    expect(fillsFromLogs(settleLogs, 'sig-settle')[0]).toMatchObject({
      kind: 'settle',
      sizeUnits: '0.050000',
      price: '500.000000',
      feeUsd: '0.000000',
      pnlUsd: e6ToDecimal(gain),
      payoutUsd: e6ToDecimal(big(pos.collateralUsd) + gain),
    });
    expect(big(vaultAcc().ownedLiquidityUsd)).toBe(ownedBefore - gain);
    expect(h.exists(positionOf(trader2, SIDE.LONG))).toBe(false);
    expect(big(marketAcc().longUnits)).toBe(0n);
    expect(big(marketAcc().lockedUsd)).toBe(0n);
    assertInvariants();
  });
});
