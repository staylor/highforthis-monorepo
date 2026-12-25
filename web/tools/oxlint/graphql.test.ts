import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import * as assert from 'remix/assert';
import { it } from 'remix/test';

import { makeApp } from './test-app.ts';

it('resolves fragments outside the ESLint target and reports a missing spread in its template', () => {
  using made = makeApp('', {
    files: {
      'app/page.ts': `
        export const page = gql\`
          query Page {
            show {
              ...Card_show
              ...FromCall_show
              ...FromComment_show
              ...Missing_show
            }
          }
        \`;
        export const standalone = gql\`fragment Orphan_show on Show { title }\`;
        export const used = gql\`fragment Summary_show on Show { title }\`;
      `,
      'app/other.ts': 'export const other = gql`query Other { show { ...Summary_show } }`;',
      'app/card.ts': `
        import tag from 'graphql-tag';
        export const title = tag\`fragment Title_show on Show { title }\`;
        export const card = tag\`fragment Card_show on Show { id ...Title_show }\`;
      `,
      'app/helpers.ts': `
        const tag = require('graphql-tag');
        export const fromCall = tag(\`fragment FromCall_show on Show { id }\` as const);
        export const fromComment = /* GraphQL */ \`fragment FromComment_show on Show { title }\`;
      `,
      'app/page.test.ts': 'const mock = gql`fragment Missing_show on Show { id }`;',
    },
  });
  const root = path.dirname(made.root);
  const project = path.join(import.meta.dirname, '../../..');
  for (const file of ['eslint.config.js', 'graphql.config.json']) {
    copyFileSync(path.join(project, file), path.join(root, file));
  }
  symlinkSync(path.join(project, 'node_modules'), path.join(root, 'node_modules'), 'junction');
  mkdirSync(path.join(root, 'graphql'));
  writeFileSync(
    path.join(root, 'graphql/schema.graphql'),
    'type Query { show: Show } type Show { id: ID!, title: String! }'
  );
  const { stderr, status } = spawnSync(
    process.execPath,
    [
      path.join(project, 'node_modules/eslint/bin/eslint.js'),
      '--format=json',
      '--output-file=report.json',
      'web/app/page.ts',
    ],
    { cwd: root, encoding: 'utf8' }
  );
  assert.equal(status, 1, stderr);
  const report = readFileSync(path.join(root, 'report.json'), 'utf8');
  const [{ messages }] = JSON.parse(report) as [
    { messages: { ruleId: string; message: string; line: number }[] },
  ];
  assert.deepEqual(
    messages
      .filter(({ ruleId }) => ruleId === '@graphql-eslint/known-fragment-names')
      .map(({ message, line }) => [message, line]),
    [['Unknown fragment "Missing_show".', 8]]
  );
  assert.deepEqual(
    messages
      .filter(({ ruleId }) => ruleId === '@graphql-eslint/no-unused-fragments')
      .map(({ message }) => message),
    ['Fragment "Orphan_show" is never used.']
  );
});
