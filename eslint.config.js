import { readFileSync } from 'node:fs';

import graphql from '@graphql-eslint/eslint-plugin';
import { CodeFileLoader } from '@graphql-tools/code-file-loader';
import { freeText } from '@graphql-tools/graphql-tag-pluck/utils';
import { defineConfig, globalIgnores } from 'eslint/config';
import { parse } from 'graphql';

import config from './graphql.config.json' with { type: 'json' };

// The processor and the cross-file fragment loader would otherwise both parse the same
// TypeScript with Babel. ESLint can run either one first, or give us new text after a fix.
const extracted = new Map();
function blocksFor(code, filePath) {
  if (!code.includes('`')) return [];
  const prior = extracted.get(filePath);
  if (prior?.code === code) return prior.blocks;
  const blocks = graphql.processor
    .preprocess(code, filePath)
    .filter((block) => typeof block !== 'string');
  extracted.set(filePath, { code, blocks });
  return blocks;
}

/**
 * graphql-eslint's processor hands ESLint each gql document in a file as a .graphql file of its
 * own, followed by the file itself. ESLint can't parse TypeScript, and oxlint lints it anyway, so
 * only the documents are kept.
 */
const gqlDocuments = {
  meta: { name: 'gql-documents' },
  supportsAutofix: true,
  preprocess: blocksFor,
  postprocess: graphql.processor.postprocess,
};

// Keep GraphQL Tools in charge of globs, virtual filenames, invalid documents and the
// shared .graphql files. Reuse the processor's templates only for the default web tags.
class WebDocuments extends CodeFileLoader {
  handleSinglePathSync(location, options) {
    const code = readFileSync(location, 'utf8');
    if (!code.includes('`')) return [];
    if (Object.keys(options.pluckConfig ?? {}).length) {
      return super.handleSinglePathSync(location, options);
    }
    // The processor only looks for these three spellings. The loader also recognizes
    // mixed-case magic comments, CommonJS imports and escaped identifiers.
    if (!/gql|graphql|GraphQL/.test(code)) {
      return /graphql|require|\\/i.test(code) ? super.handleSinglePathSync(location, options) : [];
    }
    const blocks = blocksFor(code, location);
    // The processor preserves indentation for fixes. The loader strips it. Let the
    // loader handle pluck's special indentation markers, which must be expanded once.
    if (blocks.some(({ text }) => text.includes('==>'))) {
      return super.handleSinglePathSync(location, options);
    }
    return blocks.map(({ text }) => {
      const rawSDL = freeText(text);
      return { location, rawSDL, document: parse(rawSDL) };
    });
  }
}

const webSources = 'web/app/**/*.{ts,tsx}';
const graphQLConfig = {
  ...config,
  documents: config.documents.map((pattern) =>
    pattern === `./${webSources}` ? { [pattern]: { loaders: [new WebDocuments()] } } : pattern
  ),
};

// The rules for web's and the app's operations
const operations = {
  languageOptions: {
    parser: graphql.parser,
    // Programmatic paths are relative to the working directory. Editors opened in web/
    // can use graphql-eslint's usual on-disk config lookup.
    parserOptions: process.cwd() === import.meta.dirname ? { graphQLConfig } : {},
  },
  plugins: { '@graphql-eslint': graphql },
  rules: {
    ...graphql.configs['flat/operations-all'].rules,
    '@graphql-eslint/naming-convention': [
      'error',
      {
        VariableDefinition: 'camelCase',
        OperationDefinition: {
          style: 'PascalCase',
          forbiddenPrefixes: ['Query', 'Mutation', 'Subscription', 'Get'],
          forbiddenSuffixes: ['Query', 'Mutation', 'Subscription'],
        },
        FragmentDefinition: {
          forbiddenPrefixes: ['Fragment'],
          forbiddenSuffixes: ['Fragment'],
        },
      },
    ],
    // Web interpolates fragments into its gql tags, and Apollo iOS / Apollo Kotlin read every file
    // at once, so nothing imports them with #import
    '@graphql-eslint/require-import-fragment': 'off',
    // A component's fragment stays beside it, even when only one page shows the component
    '@graphql-eslint/no-one-place-fragments': 'off',
    // Web has no normalized client cache, and AppleMusicData/settings aren't normalized by `id`
    '@graphql-eslint/require-selections': 'off',
    // Post lists read album covers from each post's editor state, eight levels down
    '@graphql-eslint/selection-set-depth': ['error', { maxDepth: 8 }],
    '@graphql-eslint/unique-fragment-name': 'off',
    '@graphql-eslint/unique-operation-name': 'off',
  },
};

export default defineConfig([
  // oxlint lints JavaScript and TypeScript; ESLint only covers GraphQL, which oxlint cannot parse
  globalIgnores(['**/*.{js,cjs,mjs}']),
  {
    files: [webSources],
    // Tests define stand-in operations against fields the schema doesn't have
    ignores: ['web/app/**/*.test.*'],
    processor: gqlDocuments,
  },
  {
    // The documents gqlDocuments takes out of web's code
    files: ['web/app/**/*.graphql'],
    ...operations,
  },
  {
    files: ['shared/graphql/*.graphql'],
    ...operations,
    rules: {
      ...operations.rules,
      '@graphql-eslint/match-document-filename': 'off',
    },
  },
]);
