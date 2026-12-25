import * as assert from 'remix/assert';
import { after, describe, it } from 'remix/test';
import { API } from 'typescript/sync';

import { makeApp } from './test-app.ts';
import { loadTypes } from './types.ts';
import { findUnusedFields } from './unused-fields.ts';

const api = new API();

/** The unused fields of an app with a query for shows */
function unused(...app: Parameters<typeof makeApp>) {
  using made = makeApp(...app);
  using types = loadTypes(api, made.root);
  return [...findUnusedFields(types).values()].flatMap((fields) => [...fields]);
}

const URL_FIELD = 'Shows: shows.edges.node.url';

describe('findUnusedFields', () => {
  after(() => api.close());

  it('checks query data with the same names as the route helpers', () => {
    const code = `
      const context = await load();
      export const titles = context.shows?.edges.map(({ node: pages }) => pages.title);
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('follows the annotation on a destructured query result', () => {
    const code = `
      type Result = { shows: { edges: { node: { title: string } }[] } | null };
      const { shows }: Result = await load();
      export const titles = shows?.edges.map(({ node }) => node.title);
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('checks data passed after a label to a generic helper', () => {
    const code = `
      const label = <T extends { title: string }>(prefix: string, row: T) => prefix + row.title;
      export const titles = (await load()).shows?.edges.map(({ node }) => label('Live: ', node));
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('follows a generic helper through a renamed default import', () => {
    const label = `
      export default function label<T extends { title: string }>(show: T) {
        return show.title;
      }
    `;
    const code = `
      import render from './label.ts';
      export const titles = (await load()).shows?.edges.map(({ node }) => render(node));
    `;
    assert.deepEqual(unused(code, { files: { 'app/label.ts': label } }), [URL_FIELD]);
  });

  it('follows a generic helper called by its property name', () => {
    const code = `
      const label = <T extends { title: string }>(show: T) => show.title;
      const helpers = { render: label };
      export const titles = (await load()).shows?.edges.map(({ node }) => helpers.render(node));
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('follows a record inside a const assertion passed to a helper', () => {
    const code = `
      const label = (card: { show: { title: string } }) => card.show.title;
      export const titles = (await load()).shows?.edges.map(({ node }) =>
        label({ show: node } as const)
      );
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('follows a record returned by a getter inside a const assertion', () => {
    const code = `
      const label = (card: { show: { title: string } }) => card.show.title;
      export const titles = (await load()).shows?.edges.map(({ node }) =>
        label({ get show() { return node; } } as const)
      );
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('can establish every read without resolving unrelated calls', () => {
    using made = makeApp(`
      const unrelated = () => 1;
      export const cards = (await load()).shows?.edges.map(({ node }) =>
        [node.title, node.url, unrelated()]
      );
    `);
    using types = loadTypes(api, made.root);
    const queries: string[] = [];
    const result = findUnusedFields({
      ...types,
      nodeTypes(nodes) {
        const asked = [...nodes];
        queries.push(...asked.map((node) => node.getText()));
        return types.nodeTypes(asked);
      },
    });
    assert.equal(result.size, 0);
    // Destructuring still needs the type of the pattern. Both direct reads
    // should resolve by symbol without requesting the type of their receiver.
    assert.ok(queries.includes('{ node }'));
    assert.ok(!queries.includes('node'));
    assert.ok(!queries.includes('unrelated()'));
  });

  it('does not count the same property on a different record as a read', () => {
    const code = `
      const other = { url: 'elsewhere' };
      export const links = (await load()).shows?.edges.map(({ node }) => [node.title, other.url]);
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('checks children of an ignored alias read through a computed key', () => {
    const types = 'export type ShowsQuery = { id: { title: string; url: string } };';
    const page = `
      import { gql, query } from './gql.ts';
      import type { ShowsQuery } from './types/graphql.ts';
      const result = await query<ShowsQuery>(gql\`query Shows { id: show { title url } }\`);
      const key = 'id';
      export const label = result[key].title;
    `;
    const files = { 'app/types/graphql.ts': types, 'app/page.ts': page };
    assert.deepEqual(unused('', { files }), ['Shows: id.url']);
  });

  it('revisits a builder when a callback is the only reader of a field', () => {
    const code = `
      const build = (kind: string, options: { labels: string[] }) => options.labels;
      const edges = (await load()).shows?.edges ?? [];
      export const labels = build('List', {
        labels: edges.map(({ node: { title } }) => title)
      });
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('follows a value passed through a builder even when all fields are read', () => {
    const code = `
      const build = (kind: string, options: { show: { title: string; url: string | null } }) =>
        [options.show.title, options.show.url];
      export const cards = (await load()).shows?.edges.map(({ node }) =>
        build('Card', { show: node })
      );
    `;
    assert.deepEqual(unused(code), []);
  });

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

  it('follows an array into an indexed record even after checking the array branch', () => {
    const code = `
      type Other = { kind: 1 } | { kind: 2 } | { kind: 3 } | { kind: 4 }
        | { kind: 5 } | { kind: 6 } | { kind: 7 };
      type Rows = Other | { id: string }[] | { [i: number]: { title: string } };
      const label = (rows: Rows) => {
        if ('kind' in rows) return '';
        const row = rows[0];
        return 'title' in row ? row.title : row.id;
      };
      export const title = label((await load()).shows?.edges.map(({ node }) => node) ?? []);
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('follows callback arguments across a large union even when the function has no fields', () => {
    const code = `
      type Other = { kind: 1 } | { kind: 2 } | { kind: 3 } | { kind: 4 }
        | { kind: 5 } | { kind: 6 } | { kind: 7 } | { kind: 8 };
      const render = (show: Show, label: Other | ((row: Show) => string)) =>
        typeof label === 'function' ? label(show) : '';
      const title = (row: { title: string }) => row.title;
      export const titles = (await load()).shows?.edges.map(({ node }) => render(node, title));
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

  it('follows a callback that says what it takes', () => {
    const code = `
      type Titled = { node: { title: string } };
      export const titles = (await load()).shows?.edges.map((edge: Titled) => edge.node.title);
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('follows what a callback answers with', () => {
    const code = `
      const pick = <Row>(rows: Row[], by: (row: Row) => { title: string }) =>
        rows.map((row) => by(row).title);
      export const titles = pick((await load()).shows?.edges ?? [], (edge) => edge.node);
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it('follows a record in a value that is written out where it goes', () => {
    const code = `
      const label = (card: { kind: string; shows: { title: string }[] }) => card.shows[0].title;
      export const labels = (await load()).shows?.edges.map(({ node }) =>
        label({ kind: 'show', shows: [node] })
      );
    `;
    assert.deepEqual(unused(code), [URL_FIELD]);
  });

  it("doesn't take a function's own name for a field's", () => {
    const types = `
      export type ShowsQuery = {
        shows: { edges: Array<{ node: { id: string, title: string, name: string } }> } | null
      };
    `;
    const code = `
      const label = (show: (() => string) | { title: string }) =>
        typeof show === 'function' ? show() : show.title;
      export const labels = (await load()).shows?.edges.map(({ node }) => label(node));
    `;
    const app = { fields: 'title name', files: { 'app/types/graphql.ts': types } };
    assert.deepEqual(unused(code, app), ['Shows: shows.edges.node.name']);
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

  it('checks browser code when it contains the only read of a field', () => {
    const code = `
      export const first = async () => (await load()).shows?.edges[0].node;
      export const title = (await first())?.title;
    `;
    const browser = `
      import { first } from '../page.ts';
      export const url = (await first())?.url;
    `;
    assert.deepEqual(unused(code, { files: { 'app/public/card.ts': browser } }), []);
  });

  it('checks an escaped gql tag in browser code even when all other fields are read', () => {
    const code =
      'export const cards = (await load()).shows?.edges.map(({ node }) => [node.title, node.url]);';
    const other = 'export const other = g\\u0071l`query Other { shows { edges { cursor } } }`;';
    assert.throws(
      () => unused(code, { files: { 'app/public/other.ts': other } }),
      /OtherQuery has no generated type/
    );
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
