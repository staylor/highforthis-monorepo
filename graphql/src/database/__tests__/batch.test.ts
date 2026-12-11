import { describe, expect, it, vi } from 'vitest';

import { batchBy, oncePerTick } from '../batch.ts';

const row = (id: string) => ({ id });

describe('batchBy', () => {
  it('loads the values asked for in one tick with one query', async () => {
    const load = vi.fn(async (ids: string[]) => ids.filter((id) => id !== 'gone').map(row));
    const byId = batchBy('id', load);

    const found = await Promise.all([byId('a'), byId('b'), byId('a'), byId('gone')]);

    expect(found).toEqual([row('a'), row('b'), row('a'), null]);
    expect(load).toHaveBeenCalledExactlyOnceWith(['a', 'b', 'gone']);
  });

  it('matches the rows by the column it was given', async () => {
    const byArtist = batchBy('artistId', async (artistIds: string[]) =>
      artistIds.map((artistId) => ({ id: `data-${artistId}`, artistId }))
    );

    await expect(byArtist('artist-1')).resolves.toEqual({
      id: 'data-artist-1',
      artistId: 'artist-1',
    });
  });

  it('starts a new query for the values of a later tick', async () => {
    const load = vi.fn(async (ids: string[]) => ids.map(row));
    const byId = batchBy('id', load);

    await byId('a');
    await byId('b');

    expect(load.mock.calls).toEqual([[['a']], [['b']]]);
  });

  it('asks for no more values at once than it was given, and for each value once', async () => {
    const load = vi.fn(async (ids: string[]) => ids.map(row));
    const byId = batchBy('id', load, 2);

    const found = await Promise.all(['a', 'b', 'c', 'a', 'd', 'e'].map((id) => byId(id)));

    expect(found.map((found) => found?.id)).toEqual(['a', 'b', 'c', 'a', 'd', 'e']);
    expect(load.mock.calls).toEqual([[['a', 'b']], [['c', 'd']], [['e']]]);
  });

  it('rejects every value of a query that fails', async () => {
    const byId = batchBy('id', async (): Promise<{ id: string }[]> => {
      throw new Error('database unavailable');
    });

    const results = await Promise.allSettled([byId('a'), byId('b')]);

    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
  });
});

describe('oncePerTick', () => {
  it('looks up once what one tick asks for more than once', async () => {
    const load = vi.fn(async (slug: string) => ({ slug }));
    const bySlug = oncePerTick(load);

    const [first, second, other] = await Promise.all([
      bySlug('wilco'),
      bySlug('wilco'),
      bySlug('geese'),
    ]);

    expect(load.mock.calls).toEqual([['wilco'], ['geese']]);
    expect(second).toBe(first);
    expect(other).toEqual({ slug: 'geese' });
  });

  it('shares it with a caller that asks later in the tick, after a promise', async () => {
    const load = vi.fn(async (slug: string) => ({ slug }));
    const bySlug = oncePerTick(load);

    const first = bySlug('wilco');
    const second = Promise.resolve().then(() => bySlug('wilco'));

    await expect(second).resolves.toBe(await first);
    expect(load).toHaveBeenCalledTimes(1);
  });

  // A later request sees what was saved since
  it('looks again in a later tick', async () => {
    const load = vi.fn(async (slug: string) => ({ slug }));
    const bySlug = oncePerTick(load);

    const first = await bySlug('wilco');
    const second = await bySlug('wilco');

    expect(load).toHaveBeenCalledTimes(2);
    expect(second).not.toBe(first);
  });

  it('fails for every caller of a lookup that fails, and looks again for the next', async () => {
    const load = vi
      .fn<(slug: string) => Promise<{ slug: string }>>()
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockImplementation(async (slug) => ({ slug }));
    const bySlug = oncePerTick(load);

    const results = await Promise.allSettled([bySlug('wilco'), bySlug('wilco')]);

    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    await expect(bySlug('wilco')).resolves.toEqual({ slug: 'wilco' });
  });
});
