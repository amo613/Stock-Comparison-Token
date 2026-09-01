import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  mapCandidate: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}));
vi.mock('@ssc/shared/db/client', () => ({ getDb: () => ({}) }));
vi.mock('@ssc/shared/db/queries/admin', () => ({ mapCandidate: mocks.mapCandidate }));

import { POST } from './route.ts';

const MINT = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';

const post = (body: unknown, token?: string) =>
  POST(
    new Request(`http://test/api/admin/candidates/${MINT}/map`, {
      method: 'POST',
      headers: token != null ? { 'x-admin-token': token } : {},
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ mint: MINT }) },
  );

const validBody = { underlyingId: 1, issuerId: 2, category: 'spot' };

beforeEach(() => {
  vi.resetAllMocks();
});

describe('POST /api/admin/candidates/[mint]/map', () => {
  it('401 ohne Admin-Token', async () => {
    expect((await post(validBody)).status).toBe(401);
    expect(mocks.mapCandidate).not.toHaveBeenCalled();
  });

  it('400 bei ungültiger Kategorie', async () => {
    const res = await post({ ...validBody, category: 'stonks' }, 'test-admin-token');
    expect(res.status).toBe(400);
    expect(mocks.mapCandidate).not.toHaveBeenCalled();
  });

  it('400 bei fehlendem issuerId', async () => {
    const res = await post({ underlyingId: 1, category: 'spot' }, 'test-admin-token');
    expect(res.status).toBe(400);
  });

  it('mappt Kandidat mit Mint aus dem Pfad', async () => {
    mocks.mapCandidate.mockResolvedValue(undefined);
    const res = await post({ ...validBody, decimals: 8 }, 'test-admin-token');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(mocks.mapCandidate).toHaveBeenCalledWith(expect.anything(), {
      mint: MINT,
      underlyingId: 1,
      issuerId: 2,
      category: 'spot',
      decimals: 8,
    });
  });
});
