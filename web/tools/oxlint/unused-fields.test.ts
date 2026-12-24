import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';
import { API } from 'typescript/sync';

import { makeApp } from './test-app.ts';
import { loadTypes } from './types.ts';
import { findUnusedFields } from './unused-fields.ts';

/** The unused fields of an app with a query for shows */
function unused(...app: Parameters<typeof makeApp>) {
  using made = makeApp(...app);
  using api = new API();
  return [...findUnusedFields(loadTypes(api, made.root)).values()].flatMap((fields) => [...fields]);
}

const URL_FIELD = 'Shows: shows.edges.node.url';

describe('findUnusedFields', () => {
  it('finds a field nothing reads', () => {
    const code = `
      const { shows } = await load();
      export const titles = shows?.edges.map(({ node }) => node.title);
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('finds a list nothing reads once, without the fields in it', () => {
    assert.deepEqual(unused('export const data = (await load()) !== null;'), ['Shows: shows']);
  });

  it('follows a record to what a helper reads of it', () => {
    const code = `
      const label = (show: { title: string; url: string | null }) => show.title;
      export const labels = (await load()).shows?.edges.map(({ node }) => label(node));
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('follows a helper that is itself the callback', () => {
    const code = `
      const label = (edge: { node: { title: string } }) => edge.node.title;
      export const labels = (await load()).shows?.edges.map(label);
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('follows a record through a spread', () => {
    const code = `
      const shows = (await load()).shows?.edges.map(({ node }) => ({ ...node, seen: true }));
      export const titles = shows?.map((show) => show.title);
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('counts what a generic function reads through its constraint', () => {
    const code = `
      const titled = <T extends { title: string }>(records: T[]) => records.map((r) => r.title);
      export const titles = titled((await load()).shows?.edges.map(({ node }) => node) ?? []);
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it("counts a field whose name is a function's keyof argument", () => {
    const code = `
      const column = <Row>(field: keyof Row & string, name: (row: Row) => string) =>
        (row: Row) => [row[field], name(row)];
      const url = column('url', (show: Show) => show.id);
      export const cells = (await load()).shows?.edges.map(({ node }) => url(node));
    `;
    assert.deepEqual(unused(code), ['Shows: shows.edges.node.title']);
  });

  it("counts everything in data that goes where it can't be followed", () => {
    assert.deepEqual(unused('export const json = JSON.stringify(await load());'), []);
  });

  it("counts a fragment's fields that the component it's beside reads", () => {
    const card = `
      import { gql } from './gql.ts';
      import type { Card_ShowFragment } from './types/graphql.ts';
      export const cardFragment = gql\`
        fragment Card_show on Show {
          id
          title
          url
        }
      \`;
      export const card = ({ show }: { show: Card_ShowFragment }) => show.title;
    `;
    const code = `
      import { card, cardFragment } from './card.ts';
      export const fragments = [cardFragment];
      export const cards = (await load()).shows?.edges.map(({ node }) => card({ show: node }));
    `;
    assert.deepEqual(unused(code, { fields: '...Card_show', files: { 'app/card.ts': card } }), [
      'Card_show: url',
    ]);
  });

  it("doesn't count what only a test reads", () => {
    const code = `
      export const titles = (await load()).shows?.edges.map(({ node }) => node.title);
      export const first = async () => (await load()).shows?.edges[0].node;
    `;
    const test = `
      import { first } from './page.ts';
      export const url = (await first())?.url;
    `;
    assert.deepEqual(unused(code, { files: { 'app/page.test.ts': test } }), [URL_FIELD]);
  });

  it('fails for a query without a generated type', () => {
    const code = 'export const other = gql`query Other { shows { edges { cursor } } }`;';
    assert.throws(() => unused(code), /OtherQuery has no generated type/);
  });
});
