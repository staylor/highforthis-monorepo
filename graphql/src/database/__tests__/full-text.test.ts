import { beforeEach, describe, expect, it, vi } from 'vitest';

import { searchSite } from '../full-text.ts';

// What the SQL matches and how it ranks is for a database to say: e2e/tests/search.spec.ts asks one

const db = vi.hoisted(() => ({ exec: vi.fn() }));

vi.mock('#/database/db.ts', () => ({ default: db }));

const none = { artist: [], venue: [], show: [], video: [], post: [], podcast: [] };

describe('searchSite', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('sorts the matches into their kinds, each in the order they came', async () => {
    db.exec.mockResolvedValueOnce({
      rows: [
        { type: 'artist', id: 'a1' },
        { type: 'show', id: 's2' },
        { type: 'artist', id: 'a2' },
        { type: 'show', id: 's1' },
      ],
    });

    await expect(searchSite('wilco')).resolves.toEqual({
      fuzzy: false,
      ids: { ...none, artist: ['a1', 'a2'], show: ['s2', 's1'] },
    });
    expect(db.exec).toHaveBeenCalledTimes(1);
  });

  it('looks for names spelled alike only when nothing has the words', async () => {
    db.exec
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ type: 'artist', id: 'a1' }] });

    await expect(searchSite('wiclo')).resolves.toEqual({
      fuzzy: true,
      ids: { ...none, artist: ['a1'] },
    });
    expect(db.exec.mock.calls.map(([statement]) => statement.text)).toEqual([
      expect.stringContaining('ts_rank'),
      expect.stringContaining('word_similarity'),
    ]);
  });

  it('has no close matches to speak of when nothing is alike either', async () => {
    db.exec.mockResolvedValue({ rows: [] });

    await expect(searchSite('xyzzy')).resolves.toEqual({ fuzzy: false, ids: none });
  });

  it('asks the database nothing for a blank search', async () => {
    await expect(searchSite('  ')).resolves.toEqual({ fuzzy: false, ids: none });
    expect(db.exec).not.toHaveBeenCalled();
  });

  it('sends what was typed as a value, cut to 100 characters', async () => {
    db.exec.mockResolvedValue({ rows: [] });

    await searchSite(`  '; drop table "Artist" ${'x'.repeat(200)}`);

    const [{ text, values }] = db.exec.mock.calls[0];
    expect(text).not.toContain('drop table');
    expect(values).toEqual([`'; drop table "Artist" ${'x'.repeat(200)}`.slice(0, 100)]);
  });
});
