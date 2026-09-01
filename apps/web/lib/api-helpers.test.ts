import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { env } from '@ssc/shared/env';
import { jsonError, parseBody, parseQuery, requireAdmin } from './api-helpers.ts';

describe('jsonError', () => {
  it('setzt Status und { error }-Body', async () => {
    const res = jsonError(404, 'weg');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'weg' });
  });
});

describe('requireAdmin', () => {
  const req = (token?: string) =>
    new Request('http://test/api/admin/candidates', {
      headers: token != null ? { 'x-admin-token': token } : {},
    });

  it('503 fail-closed ohne konfiguriertes ADMIN_TOKEN', () => {
    const saved = env.ADMIN_TOKEN;
    env.ADMIN_TOKEN = undefined;
    try {
      expect(requireAdmin(req('egal'))?.status).toBe(503);
    } finally {
      env.ADMIN_TOKEN = saved;
    }
  });

  it('401 ohne Header', () => {
    expect(requireAdmin(req())?.status).toBe(401);
  });

  it('403 bei falschem Token', () => {
    expect(requireAdmin(req('falsch'))?.status).toBe(403);
  });

  it('null bei korrektem Token', () => {
    expect(requireAdmin(req('test-admin-token'))).toBeNull();
  });
});

describe('parseQuery', () => {
  const schema = z.object({ n: z.coerce.number().int().min(1) });

  it('parst gültige Query', () => {
    const r = parseQuery(new Request('http://test/?n=5'), schema);
    expect(r).toEqual({ ok: true, data: { n: 5 } });
  });

  it('400 bei Verstoß', async () => {
    const r = parseQuery(new Request('http://test/?n=0'), schema);
    if (r.ok) throw new Error('sollte fehlschlagen');
    expect(r.response.status).toBe(400);
    expect((await r.response.json()).error).toBeTruthy();
  });
});

describe('parseBody', () => {
  const schema = z.object({ a: z.string() });
  const post = (body: string) =>
    new Request('http://test/', { method: 'POST', body });

  it('parst gültigen Body', async () => {
    const r = await parseBody(post('{"a":"x"}'), schema);
    expect(r).toEqual({ ok: true, data: { a: 'x' } });
  });

  it('400 bei kaputtem JSON', async () => {
    const r = await parseBody(post('kein json'), schema);
    if (r.ok) throw new Error('sollte fehlschlagen');
    expect(r.response.status).toBe(400);
  });

  it('400 bei Schema-Verstoß', async () => {
    const r = await parseBody(post('{"a":1}'), schema);
    if (r.ok) throw new Error('sollte fehlschlagen');
    expect(r.response.status).toBe(400);
  });
});
