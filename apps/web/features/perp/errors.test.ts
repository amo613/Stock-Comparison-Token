import { describe, expect, it } from 'vitest';
import { PERP_IDL } from '@ssc/shared/perp/constants';
import { explainTxError, programErrorCode } from './errors.ts';

const codeOf = (name: string): number => {
  const e = (PERP_IDL.errors as { code: number; name: string }[]).find((x) => x.name === name);
  if (!e) throw new Error(`IDL kennt ${name} nicht`);
  return e.code;
};

describe('programErrorCode', () => {
  it('liest Hex aus Preflight-Texten und Zahlen aus Bestätigungs-JSON', () => {
    expect(programErrorCode('Transaction simulation failed: custom program error: 0x1774')).toBe(6004);
    expect(programErrorCode('Transaction failed on-chain: {"InstructionError":[1,{"Custom":6014}]}')).toBe(6014);
    expect(programErrorCode('Blockhash expired before confirmation')).toBeNull();
  });
});

describe('explainTxError', () => {
  it('benennt Programmfehler mit Klartext aus der IDL-Zuordnung', () => {
    const limit = codeOf('PriceLimitExceeded');
    expect(explainTxError(new Error(`custom program error: 0x${limit.toString(16)}`))).toMatch(/limit/);
    const stale = codeOf('IndexStale');
    expect(explainTxError(new Error(`{"InstructionError":[1,{"Custom":${stale}}]}`))).toMatch(/stale/i);
    // Unbekannter Klartext ⇒ IDL-Nachricht, nie der Hex-Code
    const first = codeOf('NotAuthorized');
    expect(explainTxError(new Error(`custom program error: 0x${first.toString(16)}`))).not.toMatch(/0x/);
  });

  it('SOL-Mangel und Timeout bekommen ehrliche Sätze, Unbekanntes bleibt wie es ist', () => {
    expect(explainTxError(new Error('Attempt to debit an account but found no record of a prior credit. insufficient lamports'))).toMatch(/SOL/);
    expect(explainTxError(new Error('Transaction not confirmed within 60 s'))).toMatch(/may still land/);
    expect(explainTxError(new Error('Blockhash expired before confirmation'))).toMatch(/will not execute/);
    expect(explainTxError(new Error('something odd'))).toBe('something odd');
  });
});
