import { describe, expect, it } from 'vitest';
import type { PerpIndexMessage } from '@ssc/shared/redis';
import { parsePerpIndexMessage } from '../features/perp/message.ts';
import { perpWireSymbol, upsertPerpIndex } from './use-perp-index.ts';

const msg = (overrides: Partial<PerpIndexMessage> = {}): PerpIndexMessage => ({
  marketId: 1,
  symbol: 'TSLA',
  marketType: 'index',
  index: 245.5,
  conf: 0.04,
  phase: 'open',
  quality: 0,
  leverageMaxX10: 50,
  ts: '2026-09-01T12:00:00Z',
  ...overrides,
});

describe('parsePerpIndexMessage', () => {
  it('akzeptiert eine gültige Nachricht als JSON-String und als Objekt', () => {
    expect(parsePerpIndexMessage(JSON.stringify(msg()))).toEqual(msg());
    expect(parsePerpIndexMessage(msg())).toEqual(msg());
  });

  it('akzeptiert M2 mit conf null und Flags', () => {
    const m = msg({ marketType: 'convergence', symbol: 'CV-TSLAX', index: 10135, conf: null, quality: 9, phase: 'halted', leverageMaxX10: 20 });
    expect(parsePerpIndexMessage(JSON.stringify(m))).toEqual(m);
  });

  it('lehnt kaputtes JSON, fremde Shapes und unbekannte Enum-Werte ab (null, nie werfen)', () => {
    expect(parsePerpIndexMessage('{nope')).toBeNull();
    expect(parsePerpIndexMessage(undefined)).toBeNull();
    // Preis-Nachricht auf demselben Socket => nicht unsere
    expect(parsePerpIndexMessage(JSON.stringify({ mint: 'M', symbol: 'AAPLx', price: 1 }))).toBeNull();
    expect(parsePerpIndexMessage(JSON.stringify(msg({ phase: 'overnight' as PerpIndexMessage['phase'] })))).toBeNull();
    expect(parsePerpIndexMessage(JSON.stringify(msg({ index: '245' as unknown as number })))).toBeNull();
  });
});

describe('upsertPerpIndex', () => {
  it('legt den Markt an, ersetzt ihn und mutiert die alte Map nicht', () => {
    const prev = new Map<string, PerpIndexMessage>();
    const first = upsertPerpIndex(prev, msg());
    expect(first).not.toBe(prev);
    expect(prev.size).toBe(0);
    const second = upsertPerpIndex(first, msg({ index: 246 }));
    expect(second.get('TSLA')?.index).toBe(246);
    expect(second.size).toBe(1);
  });

  it('hält mehrere Märkte nebeneinander', () => {
    const m = upsertPerpIndex(upsertPerpIndex(new Map(), msg()), msg({ symbol: 'SPCX', marketType: 'pre_ipo' }));
    expect([...m.keys()].sort()).toEqual(['SPCX', 'TSLA']);
  });
});

describe('perpWireSymbol', () => {
  it('präfixiert das Markt-Symbol für das ws-fanout-Protokoll', () => {
    expect(perpWireSymbol('TSLA')).toBe('perp:TSLA');
    expect(perpWireSymbol('CV-TSLAX')).toBe('perp:CV-TSLAX');
  });
});
