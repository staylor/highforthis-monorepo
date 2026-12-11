import { GraphQLError } from 'graphql';
import { inList } from 'remix/data-table';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { posts, showArtists } from '#/database/tables.ts';

import { addList, parseInput, removeRows, replaceList } from '../helpers.ts';

const db = vi.hoisted(() => ({ deleteMany: vi.fn(), createMany: vi.fn() }));

vi.mock('#/database/db.ts', () => ({ default: db }));

const showSchema = z.object({
  artists: z.array(z.string()),
  schedule: z.object({ localDate: z.string() }),
  title: z.string().min(1).nullish(),
});

describe('parseInput', () => {
  it('answers the input as its schema reads it, without fields the schema leaves out', () => {
    const input = {
      artists: ['Phish'],
      schedule: { localDate: '2026-11-01' },
      title: null,
      unknown: true,
    };

    expect(parseInput(showSchema, input)).toEqual({
      artists: ['Phish'],
      schedule: { localDate: '2026-11-01' },
      title: null,
    });
  });

  it("says what's wrong with each field, as the request's mistake", () => {
    let error: unknown;
    try {
      parseInput(showSchema, { artists: ['Phish', 5], title: '' });
    } catch (thrown) {
      error = thrown;
    }

    expect(error).toBeInstanceOf(GraphQLError);
    expect(error).toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    expect((error as GraphQLError).message).toMatch(
      /^Invalid input \(artists\.1: .+; schedule: .+; title: .+\)$/
    );
  });
});

describe('removeRows', () => {
  // The web release before this one declares the IDs as [String], so one can be null
  it('deletes the rows with the IDs, skipping a null', async () => {
    await expect(removeRows(posts, ['post-1', null, 'post-2'])).resolves.toBeTruthy();
    expect(db.deleteMany).toHaveBeenCalledWith(posts, {
      where: inList('id', ['post-1', 'post-2']),
    });
  });

  // It answered false, which the admin read as nothing deleted, and the error was never logged
  it("lets the database's failure through, to be logged as the server's", async () => {
    db.deleteMany.mockRejectedValueOnce(new Error('violates foreign key constraint'));

    await expect(removeRows(posts, ['post-1'])).rejects.toThrow('violates foreign key constraint');
  });
});

describe('a list in a join table', () => {
  it('is saved once each, numbered in order', async () => {
    await addList(db as never, showArtists, { showId: 'show-1' }, 'artistId', ['a', 'b', 'a']);

    expect(db.createMany).toHaveBeenCalledWith(showArtists, [
      { showId: 'show-1', artistId: 'a', position: 0 },
      { showId: 'show-1', artistId: 'b', position: 1 },
    ]);
  });

  it('saves nothing for an empty list, and replaces the old list with it', async () => {
    db.createMany.mockClear();

    await replaceList(db as never, showArtists, { showId: 'show-1' }, 'artistId', []);

    expect(db.deleteMany).toHaveBeenCalledWith(showArtists, { where: { showId: 'show-1' } });
    expect(db.createMany).not.toHaveBeenCalled();
  });
});
