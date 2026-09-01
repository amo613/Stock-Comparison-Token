import { describe, expect, it } from 'vitest';
import type { DecodedMint } from '@ssc/shared/solana/multiplier';
import { MULTIPLIER_SOURCE, planMultiplierUpdate } from './multiplier.job.ts';

const now = new Date('2026-08-31T15:00:00Z');
const future = Math.floor(now.getTime() / 1000) + 3600;
const past = Math.floor(now.getTime() / 1000) - 3600;

const mint = (scaledUi: DecodedMint['scaledUi'], isToken2022 = true): DecodedMint => ({
  supply: 0n,
  decimals: 8,
  isToken2022,
  extensions: [],
  scaledUi,
});

const row = (over: Partial<Parameters<typeof planMultiplierUpdate>[0]> = {}) => ({
  id: 7,
  sharesMultiplier: '1.052300000000000000',
  pendingMultiplier: null as string | null,
  pendingMultiplierAt: null as Date | null,
  isToken2022: true,
  ...over,
});

describe('planMultiplierUpdate (String-numeric vs f64)', () => {
  it('DB-numeric mit 18 Nachkommastellen == f64: keine Änderung', () => {
    const d = mint({ multiplier: 1.0523, newMultiplier: 0, newMultiplierEffectiveTs: 0 });
    expect(planMultiplierUpdate(row(), d, now)).toBeNull();
  });

  it('Rauschen unterhalb 1e-12 ist keine Änderung', () => {
    const d = mint({ multiplier: 1.0523 + 1e-13, newMultiplier: 0, newMultiplierEffectiveTs: 0 });
    expect(planMultiplierUpdate(row(), d, now)).toBeNull();
  });

  it('echte Änderung: Wert + Zeitpunkt + Quelle + History-Zeile', () => {
    const d = mint({ multiplier: 2.1046, newMultiplier: 0, newMultiplierEffectiveTs: 0 });
    const plan = planMultiplierUpdate(row(), d, now);
    expect(plan?.set).toEqual({
      sharesMultiplier: '2.1046',
      sharesMultiplierAt: now,
      multiplierSource: MULTIPLIER_SOURCE,
    });
    expect(plan?.history).toEqual({
      tokenId: 7,
      changedAt: now,
      sharesMultiplier: '2.1046',
      source: MULTIPLIER_SOURCE,
    });
  });

  it('ohne ScaledUi-Extension gilt Multiplikator 1 (kein Token-2022)', () => {
    const plan = planMultiplierUpdate(row({ isToken2022: false }), mint(null, false), now);
    // DB hat 1.0523, on-chain 1 => Änderung auf 1
    expect(plan?.set.sharesMultiplier).toBe('1');
    expect(plan?.history).not.toBeNull();
  });

  it('geplanter Multiplikator vor Wirksamkeit: nur pending-Felder', () => {
    const d = mint({ multiplier: 1.0523, newMultiplier: 2.1046, newMultiplierEffectiveTs: future });
    const plan = planMultiplierUpdate(row(), d, now);
    expect(plan?.set).toEqual({
      pendingMultiplier: '2.1046',
      pendingMultiplierAt: new Date(future * 1000),
    });
    expect(plan?.history).toBeNull();
  });

  it('unveränderter pending-Stand: nichts zu tun', () => {
    const d = mint({ multiplier: 1.0523, newMultiplier: 2.1046, newMultiplierEffectiveTs: future });
    const r = row({ pendingMultiplier: '2.104600000000000000', pendingMultiplierAt: new Date(future * 1000) });
    expect(planMultiplierUpdate(r, d, now)).toBeNull();
  });

  it('pending wirksam geworden (Split): Wert übernommen, pending geleert, History', () => {
    const d = mint({ multiplier: 1.0523, newMultiplier: 2.1046, newMultiplierEffectiveTs: past });
    const r = row({ pendingMultiplier: '2.104600000000000000', pendingMultiplierAt: new Date(past * 1000) });
    const plan = planMultiplierUpdate(r, d, now);
    expect(plan?.set.sharesMultiplier).toBe('2.1046');
    expect(plan?.set.pendingMultiplier).toBeNull();
    expect(plan?.set.pendingMultiplierAt).toBeNull();
    expect(plan?.history?.sharesMultiplier).toBe('2.1046');
  });

  it('is_token_2022-Flip allein erzeugt Update ohne History', () => {
    const d = mint({ multiplier: 1.0523, newMultiplier: 0, newMultiplierEffectiveTs: 0 }, true);
    const plan = planMultiplierUpdate(row({ isToken2022: false }), d, now);
    expect(plan?.set).toEqual({ isToken2022: true });
    expect(plan?.history).toBeNull();
  });
});
