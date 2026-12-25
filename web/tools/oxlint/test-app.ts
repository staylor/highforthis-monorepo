import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Makes an app with a query for shows in a folder of its own, given the rest of the query's file and
 * more files
 */
export function makeApp(
  code: string,
  { above = '', fields = 'title url', files = {} as Record<string, string> } = {}
) {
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
              ${above && `${above}\n`}node {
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
  const folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'unused-fields-')));
  // The checkout itself can be under an app/ folder, as in /app/web/app/page.ts.
  const root = path.join(folder, 'app', 'web');
  for (const [name, text] of Object.entries(app)) {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return { root, [Symbol.dispose]: () => rmSync(folder, { recursive: true }) };
}
