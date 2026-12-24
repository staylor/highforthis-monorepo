import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import * as assert from 'remix/assert';
import { afterEach, beforeEach, describe, it } from 'remix/test';

import { findUnusedFields } from './unused-fields.ts';

let root: string;

beforeEach(() => {
  root = realpathSync(mkdtempSync(path.join(tmpdir(), 'unused-fields-')));
});

afterEach(() => {
  rmSync(root, { recursive: true });
});

/** The unused fields of an app with a query for shows, given its code and more of its files */
function unused(code: string, { fields = 'title url', files = {} as Record<string, string> } = {}) {
  const app = {
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        strict: true,
        lib: ['ES2024'],
        types: [],
        module: 'NodeNext',
        target: 'ESNext',
        allowImportingTsExtensions: true,
        noEmit: true,
      },
    }),
    'package.json': '{ "type": "module" }',
    'app/gql.ts': `
      export const gql = (text: TemplateStringsArray, ...inserted: unknown[]) => ({ text, inserted });
      export declare function query<T>(document: object): Promise<T>;
    `,
    'app/types/graphql.ts': `
      export type ShowsQuery = {
        shows: { edges: Array<{ cursor: string, node: { id: string, title: string, url: string | null } }> } | null
      };
      export type Card_ShowFragment = { id: string, title: string, url: string | null };
    `,
    'app/page.ts': `
      import { gql, query } from './gql.ts';
      import type { ShowsQuery } from './types/graphql.ts';
      const showsQuery = gql\`
        query Shows {
          shows {
            edges {
              node {
                id
                ${fields}
              }
            }
          }
        }
      \`;
      const load = () => query<ShowsQuery>(showsQuery);
      type Show = NonNullable<ShowsQuery['shows']>['edges'][number]['node'];
      ${code}
    `,
    ...files,
  };
  for (const [name, text] of Object.entries(app)) {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return findUnusedFields(root).map(({ field }) => field);
}

const URL_FIELD = 'Shows: shows.edges.node.url';

describe('findUnusedFields', () => {
  it('reports a field nothing reads, and where it is', () => {
    const code = `
      const { shows } = await load();
      export const titles = shows?.edges.map(({ node }) => node.title);
    `;
    assert.deepEqual(unused(code, { fields: 'title\nurl' }), [URL_FIELD]);
    assert.deepEqual(findUnusedFields(root), [{ file: 'app/page.ts', line: 11, field: URL_FIELD }]);
  });

  it('reports a list nothing reads once, without the fields in it', () => {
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

  it('leaves a field with a keep-unused comment above it', () => {
    const code = `
      export const titles = (await load()).shows?.edges.map(({ node }) => node.title);
    `;
    assert.deepEqual(unused(code, { fields: 'title\n# keep-unused: for the app\nurl' }), []);
  });

  it('fails for a query without a generated type', () => {
    const code = 'export const other = gql`query Other { shows { edges { cursor } } }`;';
    assert.throws(() => unused(code), /OtherQuery has no generated type/);
  });
});
