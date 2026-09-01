import { describe, expect, it } from 'vitest';
import { parseClientMessage, Registry } from './registry.ts';

// Clients sind für die Registry opake Referenzen — Plain Objects reichen.
const client = (id: string) => ({ id });

describe('Registry', () => {
  it('meldet nur den ersten Subscriber eines Symbols', () => {
    const r = new Registry<object>();
    const a = client('a');
    const b = client('b');
    expect(r.subscribe(a, 'AAPLx')).toBe(true);
    expect(r.subscribe(b, 'AAPLx')).toBe(false);
    expect(r.clients('AAPLx')?.size).toBe(2);
    expect(r.symbols()).toEqual(['AAPLx']);
  });

  it('Doppel-Subscribe desselben Clients ist ein no-op', () => {
    const r = new Registry<object>();
    const a = client('a');
    expect(r.subscribe(a, 'AAPLx')).toBe(true);
    expect(r.subscribe(a, 'AAPLx')).toBe(false);
    expect(r.clients('AAPLx')?.size).toBe(1);
    // trotz Doppel-Subscribe reicht EIN Unsubscribe für "letzter weg"
    expect(r.unsubscribe(a, 'AAPLx')).toBe(true);
    expect(r.symbols()).toEqual([]);
  });

  it('meldet nur den letzten Unsubscribe', () => {
    const r = new Registry<object>();
    const a = client('a');
    const b = client('b');
    r.subscribe(a, 'AAPLx');
    r.subscribe(b, 'AAPLx');
    expect(r.unsubscribe(a, 'AAPLx')).toBe(false);
    expect(r.unsubscribe(b, 'AAPLx')).toBe(true);
    expect(r.clients('AAPLx')).toBeUndefined();
  });

  it('Unsubscribe ohne Subscription ist ein no-op', () => {
    const r = new Registry<object>();
    const a = client('a');
    expect(r.unsubscribe(a, 'AAPLx')).toBe(false);
    r.subscribe(a, 'AAPLx');
    expect(r.unsubscribe(a, 'TSLAx')).toBe(false);
    expect(r.symbols()).toEqual(['AAPLx']);
  });

  it('nach letztem Unsubscribe ist der nächste Subscribe wieder "erster"', () => {
    const r = new Registry<object>();
    const a = client('a');
    r.subscribe(a, 'AAPLx');
    r.unsubscribe(a, 'AAPLx');
    expect(r.subscribe(a, 'AAPLx')).toBe(true);
  });

  it('removeClient räumt alle Symbole und meldet nur die verwaisten', () => {
    const r = new Registry<object>();
    const a = client('a');
    const b = client('b');
    r.subscribe(a, 'AAPLx'); // a exklusiv
    r.subscribe(a, 'TSLAx'); // geteilt mit b
    r.subscribe(b, 'TSLAx');
    expect(r.removeClient(a).sort()).toEqual(['AAPLx']);
    expect(r.clients('TSLAx')?.size).toBe(1);
    expect(r.symbols()).toEqual(['TSLAx']);
    // erneutes removeClient ist ein no-op
    expect(r.removeClient(a)).toEqual([]);
  });

  it('removeClient eines unbekannten Clients ist ein no-op', () => {
    const r = new Registry<object>();
    expect(r.removeClient(client('ghost'))).toEqual([]);
  });
});

describe('parseClientMessage', () => {
  it('akzeptiert subscribe und unsubscribe', () => {
    expect(parseClientMessage('{"type":"subscribe","symbol":"AAPLx"}')).toEqual({
      type: 'subscribe',
      symbol: 'AAPLx',
    });
    expect(parseClientMessage('{"type":"unsubscribe","symbol":"AAPLx"}')).toEqual({
      type: 'unsubscribe',
      symbol: 'AAPLx',
    });
  });

  it('ignoriert zusätzliche Felder', () => {
    expect(parseClientMessage('{"type":"subscribe","symbol":"AAPLx","x":1}')).toEqual({
      type: 'subscribe',
      symbol: 'AAPLx',
    });
  });

  it.each([
    ['kein JSON', 'hello'],
    ['JSON, aber kein Objekt', '42'],
    ['null', 'null'],
    ['Array', '["subscribe","AAPLx"]'],
    ['unbekannter type', '{"type":"ping","symbol":"AAPLx"}'],
    ['type fehlt', '{"symbol":"AAPLx"}'],
    ['symbol fehlt', '{"type":"subscribe"}'],
    ['symbol kein String', '{"type":"subscribe","symbol":7}'],
    ['symbol leer', '{"type":"subscribe","symbol":""}'],
    ['symbol zu lang', `{"type":"subscribe","symbol":"${'A'.repeat(65)}"}`],
  ])('lehnt ab: %s', (_name, raw) => {
    expect(parseClientMessage(raw)).toBeNull();
  });
});
