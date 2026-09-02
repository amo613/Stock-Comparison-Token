import { describe, expect, it } from 'vitest';
import { parseClientMessage, Registry } from './registry.ts';

// Clients sind für die Registry opake Referenzen — Plain Objects reichen.
const client = (id: string) => ({ id });

describe('Registry', () => {
  it('meldet nur den ersten Subscriber eines Kanals', () => {
    const r = new Registry<object>();
    const a = client('a');
    const b = client('b');
    expect(r.subscribe(a, 'price:AAPLx')).toBe(true);
    expect(r.subscribe(b, 'price:AAPLx')).toBe(false);
    expect(r.clients('price:AAPLx')?.size).toBe(2);
    expect(r.channels()).toEqual(['price:AAPLx']);
  });

  it('Doppel-Subscribe desselben Clients ist ein no-op', () => {
    const r = new Registry<object>();
    const a = client('a');
    expect(r.subscribe(a, 'price:AAPLx')).toBe(true);
    expect(r.subscribe(a, 'price:AAPLx')).toBe(false);
    expect(r.clients('price:AAPLx')?.size).toBe(1);
    // trotz Doppel-Subscribe reicht EIN Unsubscribe für "letzter weg"
    expect(r.unsubscribe(a, 'price:AAPLx')).toBe(true);
    expect(r.channels()).toEqual([]);
  });

  it('meldet nur den letzten Unsubscribe', () => {
    const r = new Registry<object>();
    const a = client('a');
    const b = client('b');
    r.subscribe(a, 'price:AAPLx');
    r.subscribe(b, 'price:AAPLx');
    expect(r.unsubscribe(a, 'price:AAPLx')).toBe(false);
    expect(r.unsubscribe(b, 'price:AAPLx')).toBe(true);
    expect(r.clients('price:AAPLx')).toBeUndefined();
  });

  it('Unsubscribe ohne Subscription ist ein no-op', () => {
    const r = new Registry<object>();
    const a = client('a');
    expect(r.unsubscribe(a, 'price:AAPLx')).toBe(false);
    r.subscribe(a, 'price:AAPLx');
    expect(r.unsubscribe(a, 'price:TSLAx')).toBe(false);
    expect(r.channels()).toEqual(['price:AAPLx']);
  });

  it('nach letztem Unsubscribe ist der nächste Subscribe wieder "erster"', () => {
    const r = new Registry<object>();
    const a = client('a');
    r.subscribe(a, 'price:AAPLx');
    r.unsubscribe(a, 'price:AAPLx');
    expect(r.subscribe(a, 'price:AAPLx')).toBe(true);
  });

  it('removeClient räumt alle Kanäle und meldet nur die verwaisten', () => {
    const r = new Registry<object>();
    const a = client('a');
    const b = client('b');
    r.subscribe(a, 'price:AAPLx'); // a exklusiv
    r.subscribe(a, 'price:TSLAx'); // geteilt mit b
    r.subscribe(b, 'price:TSLAx');
    expect(r.removeClient(a).sort()).toEqual(['price:AAPLx']);
    expect(r.clients('price:TSLAx')?.size).toBe(1);
    expect(r.channels()).toEqual(['price:TSLAx']);
    // erneutes removeClient ist ein no-op
    expect(r.removeClient(a)).toEqual([]);
  });

  it('removeClient eines unbekannten Clients ist ein no-op', () => {
    const r = new Registry<object>();
    expect(r.removeClient(client('ghost'))).toEqual([]);
  });

  it('perp-Kanal: erster/letzter Subscriber wie beim Token-Kanal', () => {
    const r = new Registry<object>();
    const a = client('a');
    const b = client('b');
    expect(r.subscribe(a, 'perp:TSLA')).toBe(true);
    expect(r.subscribe(b, 'perp:TSLA')).toBe(false);
    expect(r.unsubscribe(a, 'perp:TSLA')).toBe(false);
    expect(r.unsubscribe(b, 'perp:TSLA')).toBe(true);
    expect(r.clients('perp:TSLA')).toBeUndefined();
  });

  it('Mischung: perp- und price-Kanäle desselben Symbols sind getrennte Schlüssel', () => {
    const r = new Registry<object>();
    const a = client('a');
    const b = client('b');
    r.subscribe(a, 'price:TSLA');
    r.subscribe(a, 'perp:TSLA');
    r.subscribe(b, 'perp:TSLA');
    expect(r.channels().sort()).toEqual(['perp:TSLA', 'price:TSLA']);
    // a geht: price:TSLA verwaist, perp:TSLA hält b
    expect(r.removeClient(a)).toEqual(['price:TSLA']);
    expect(r.clients('perp:TSLA')?.size).toBe(1);
    expect(r.channels()).toEqual(['perp:TSLA']);
  });
});

describe('parseClientMessage', () => {
  it('akzeptiert subscribe und unsubscribe (Token-Symbol => kind price)', () => {
    expect(parseClientMessage('{"type":"subscribe","symbol":"AAPLx"}')).toEqual({
      type: 'subscribe',
      kind: 'price',
      symbol: 'AAPLx',
    });
    expect(parseClientMessage('{"type":"unsubscribe","symbol":"AAPLx"}')).toEqual({
      type: 'unsubscribe',
      kind: 'price',
      symbol: 'AAPLx',
    });
  });

  it('perp:-Präfix => kind perp, Markt-Symbol ohne Präfix', () => {
    expect(parseClientMessage('{"type":"subscribe","symbol":"perp:TSLA"}')).toEqual({
      type: 'subscribe',
      kind: 'perp',
      symbol: 'TSLA',
    });
    expect(parseClientMessage('{"type":"unsubscribe","symbol":"perp:CV-TSLAX"}')).toEqual({
      type: 'unsubscribe',
      kind: 'perp',
      symbol: 'CV-TSLAX',
    });
  });

  it('ignoriert zusätzliche Felder', () => {
    expect(parseClientMessage('{"type":"subscribe","symbol":"AAPLx","x":1}')).toEqual({
      type: 'subscribe',
      kind: 'price',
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
    ['unbekannter Präfix', '{"type":"subscribe","symbol":"foo:TSLA"}'],
    ['Präfix ohne Markt-Symbol', '{"type":"subscribe","symbol":"perp:"}'],
    ['Präfix in falscher Schreibweise', '{"type":"subscribe","symbol":"PERP:TSLA"}'],
  ])('lehnt ab: %s', (_name, raw) => {
    expect(parseClientMessage(raw)).toBeNull();
  });
});
