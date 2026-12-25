import { createRequire } from 'node:module';

import type {
  DefinitionNode,
  DocumentNode,
  FieldNode,
  parse as ParseGraphql,
  ParseOptions,
  SelectionSetNode,
} from 'graphql';

/** A query or a fragment. What a mutation answers with is often there only because one must be. */
export interface Document {
  name: string;
  type: 'Query' | 'Fragment';
  selectionSet: SelectionSetNode;
}

export interface Field {
  node: FieldNode;
  /** Where it is in its document: `Venue: venue.featuredMedia.type` */
  path: string;
}

let parseGraphql: ((source: string, options?: ParseOptions) => DocumentNode) | undefined;

/** Loads `graphql` only on runs that actually parse a document. Warm runs with none to report skip it. */
function parseDocument(source: string, options?: ParseOptions) {
  if (!parseGraphql) {
    const require = createRequire(import.meta.url);
    ({ parse: parseGraphql } = require('graphql/language/parser.js') as {
      parse: typeof ParseGraphql;
    });
  }
  return parseGraphql(source, options);
}

/**
 * The queries and fragments in the text of a gql tag. Spaces take the place of the fragments it
 * has as `${…}`, so what's in it stays where it is in the file.
 */
export function documentsIn(text: string, options?: ParseOptions): Document[] {
  const source = text.replace(/\$\{[^}]*\}/g, (inserted) => inserted.replace(/[^\n]/g, ' '));
  return parseDocument(source, options).definitions.flatMap(toDocument);
}

function toDocument(definition: DefinitionNode): Document[] {
  if (definition.kind === 'FragmentDefinition') {
    const { name, selectionSet } = definition;
    return [{ name: name.value, type: 'Fragment', selectionSet }];
  }
  if (definition.kind === 'OperationDefinition' && definition.operation === 'query') {
    const { name, selectionSet } = definition;
    return [{ name: name?.value ?? '', type: 'Query', selectionSet }];
  }
  return [];
}

/** A document's own fields, and those in each that `isEntered`. The fragments it spreads aren't. */
export function fieldsIn(document: Document, isEntered: (field: Field) => boolean): Field[] {
  const list = ({ selections }: SelectionSetNode, parent: string): Field[] =>
    selections.flatMap((node) => {
      if (node.kind === 'FragmentSpread') return [];
      if (node.kind === 'InlineFragment') return list(node.selectionSet, parent);
      const field = { node, path: `${parent}${responseName(node)}` };
      return node.selectionSet && isEntered(field)
        ? [field, ...list(node.selectionSet, `${field.path}.`)]
        : [field];
    });
  return list(document.selectionSet, `${document.name}: `);
}

/** What a field is called in the answer */
export const responseName = ({ alias, name }: FieldNode) => (alias ?? name).value;
