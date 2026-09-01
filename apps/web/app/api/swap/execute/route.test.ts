import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  ultraExecute: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  markSwapExecuted: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}));
vi.mock('@ssc/shared/db/client', () => ({ getDb: () => ({}) }));
vi.mock('@ssc/shared/clients/jupiter', () => ({ ultraExecute: mocks.ultraExecute }));
vi.mock('@ssc/shared/db/queries/swap', () => ({ markSwapExecuted: mocks.markSwapExecuted }));

import { POST } from './route.ts';

const post = (body: unknown) =>
  POST(new Request('http://test/api/swap/execute', { method: 'POST', body: JSON.stringify(body) }));

beforeEach(() => {
  vi.resetAllMocks();
});

describe('POST /api/swap/execute', () => {
  it('400 bei fehlendem swapLogId', async () => {
    const res = await post({ signedTransaction: 'tx', requestId: 'r1' });
    expect(res.status).toBe(400);
    expect(mocks.ultraExecute).not.toHaveBeenCalled();
  });

  it('Success => confirmed + Signatur im Log', async () => {
    mocks.ultraExecute.mockResolvedValue({ status: 'Success', signature: 'sig123' });
    const res = await post({ signedTransaction: 'tx', requestId: 'r1', swapLogId: 42 });
    expect(await res.json()).toEqual({ status: 'confirmed', signature: 'sig123', error: null });
    expect(mocks.markSwapExecuted).toHaveBeenCalledWith(expect.anything(), 42, {
      signature: 'sig123',
      status: 'confirmed',
    });
  });

  it('Failed => failed + Fehler durchgereicht', async () => {
    mocks.ultraExecute.mockResolvedValue({ status: 'Failed', error: 'slippage' });
    const res = await post({ signedTransaction: 'tx', requestId: 'r1', swapLogId: 42 });
    expect(await res.json()).toEqual({ status: 'failed', signature: null, error: 'slippage' });
    expect(mocks.markSwapExecuted).toHaveBeenCalledWith(expect.anything(), 42, {
      signature: undefined,
      status: 'failed',
    });
  });
});
