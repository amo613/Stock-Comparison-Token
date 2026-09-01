import { beforeEach, describe, expect, it, vi } from 'vitest';

// Route fragt issuer direkt per Drizzle ab — Chain-Mock bis .limit().
const state = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock('@ssc/shared/db/client', () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => state.rows }) }),
    }),
  }),
}));

import { GET } from './route.ts';

const get = (slug: string) =>
  GET(new Request(`http://test/api/issuers/${slug}`), { params: Promise.resolve({ slug }) });

const DAY_MS = 86_400_000;

beforeEach(() => {
  state.rows = [];
});

describe('GET /api/issuers/[slug]', () => {
  it('404 bei unbekanntem Slug', async () => {
    expect((await get('nope')).status).toBe(404);
  });

  it('needsReview false bei frischem reviewed_at', async () => {
    state.rows = [{ slug: 'backed', reviewedAt: new Date(Date.now() - 10 * DAY_MS) }];
    const body = await (await get('backed')).json();
    expect(body.needsReview).toBe(false);
    expect(body.issuer.slug).toBe('backed');
  });

  it('needsReview true nach mehr als 90 Tagen (plan.md §10)', async () => {
    state.rows = [{ slug: 'backed', reviewedAt: new Date(Date.now() - 91 * DAY_MS) }];
    expect((await (await get('backed')).json()).needsReview).toBe(true);
  });

  it('needsReview true wenn nie reviewed', async () => {
    state.rows = [{ slug: 'backed', reviewedAt: null }];
    expect((await (await get('backed')).json()).needsReview).toBe(true);
  });
});
