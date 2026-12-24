import path from 'node:path';

import { parse, type DefinitionNode, type FieldNode, type SelectionSetNode } from 'graphql';
// TypeScript 7.0 has no API to ask it about types, so this uses the last release that does
import ts from 'typescript-6';

// Finds the fields that web's queries and fragments ask for and no code reads. A field's own name
// isn't enough to go by: a page's query is often in another file from what reads it, and many
// types have a `name`. So it asks TypeScript which declaration each `node.name` reads, and follows
// data as it's passed on to a prop, a helper's parameter or a variable of another type. A field
// is used if its declaration, or one its value ends up under, is read.
//
// Where it can't follow data, as into `JSON.stringify` or an `any`, all of that data counts as
// used. So it can miss an unused field, but seldom reports one that's read.

export interface UnusedField {
  file: string;
  line: number;
  /** Where the field is in its document: `Venue: venue.featuredMedia.type` */
  field: string;
}

/** The fields to leave alone: an ID says which record it is, whether or not anything reads it */
const IGNORED = new Set(['id', '__typename']);

/** The comment, on a line of its own above a field, that keeps one this reports by mistake */
const KEEP = /^\s*#\s*keep-unused\b/;

// How far into nested types to follow data. Some of the libraries' types never end.
const MAX_DEPTH = 14;

const { TypeFlags } = ts;
const OBJECT = TypeFlags.Object | TypeFlags.Intersection;
const UNTYPED = TypeFlags.Any | TypeFlags.Unknown;

/** The unused fields of the app at `root`, which has a tsconfig.json and its code in `app/`. */
export function findUnusedFields(root: string): UnusedField[] {
  const program = createProgram(root);
  const app = `${root}/app/`;
  const files = program
    .getSourceFiles()
    .filter(({ fileName }) => fileName.startsWith(app) && !/\.(test|fixtures)\./.test(fileName));
  const generated = files.find(({ fileName }) => fileName === `${app}types/graphql.ts`);
  if (!generated) {
    throw new Error(`${app}types/graphql.ts is missing. Run pnpm codegen.`);
  }

  const checker = program.getTypeChecker();
  // Some of what TypeScript makes up itself, such as a JSX tag's signature, is in no file
  const inApp = (node: ts.Node) =>
    (node.getSourceFile() as ts.SourceFile | undefined)?.fileName.startsWith(app) ?? false;
  const code = files.filter(({ fileName }) => !fileName.startsWith(`${app}types/`));
  const used = usedDeclarations(checker, code, inApp);
  return unusedIn(checker, code, generated, used, root);
}

function createProgram(root: string) {
  const config = ts.getParsedCommandLineOfConfigFile(
    `${root}/tsconfig.json`,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic({ messageText }) {
        throw new Error(ts.flattenDiagnosticMessageText(messageText, '\n'));
      },
    }
  );
  if (!config) {
    throw new Error(`${root} has no tsconfig.json`);
  }
  return ts.createProgram(config.fileNames, config.options);
}

const members = (type: ts.Type) => (type.isUnion() ? type.types : [type]);

/** Every property declaration in the app that code reads, or whose value ends up in one that is */
function usedDeclarations(
  checker: ts.TypeChecker,
  code: readonly ts.SourceFile[],
  inApp: (node: ts.Node) => boolean
) {
  const used = new Set<ts.Declaration>();
  /** For each declaration, those whose values are passed on to it */
  const sources = new Map<ts.Declaration, Set<ts.Declaration>>();
  const allRead = new Set<ts.Type>();
  const followed = new Set<string>();

  const isAppProperty = (property: ts.Symbol) => property.declarations?.some(inApp) ?? false;

  const read = (property?: ts.Symbol) => {
    for (const declaration of property?.declarations ?? []) {
      used.add(declaration);
    }
  };

  const readNamed = (type: ts.Type, name: string) => {
    for (const member of members(checker.getApparentType(type))) {
      read(checker.getPropertyOfType(member, name));
    }
  };

  /** What an array or a tuple holds */
  const itemTypes = (type: ts.Type) =>
    checker.isArrayType(type) || checker.isTupleType(type)
      ? checker.getTypeArguments(type as ts.TypeReference)
      : undefined;

  const typeArguments = (type: ts.Type): readonly ts.Type[] =>
    type.flags & TypeFlags.Object && (type as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference
      ? checker.getTypeArguments(type as ts.TypeReference)
      : [];

  /** A type's members, with a promise's result in place of the promise */
  const settled = (type: ts.Type): ts.Type[] =>
    members(type).flatMap((member) => {
      const [result] = /^Promise(Like)?$/.test(member.symbol?.name) ? typeArguments(member) : [];
      return result ? settled(result) : [member];
    });

  /** Counts everything in a type as read, for data that goes where it can't be followed */
  const readAll = (type: ts.Type) => {
    for (const member of settled(type)) {
      if (allRead.has(member) || !(member.flags & OBJECT)) continue;
      allRead.add(member);
      const items = itemTypes(member);
      if (items) {
        items.forEach(readAll);
        continue;
      }
      for (const property of member.getProperties().filter(isAppProperty)) {
        read(property);
        readAll(checker.getTypeOfSymbol(property));
      }
    }
  };

  /** Follows data of one type to where it's used as another */
  const follow = (from: ts.Type, to: ts.Type, depth = 0) => {
    // A component's handle goes to helpers that take any component's, and don't read its props
    if (from === to || depth > MAX_DEPTH || from.symbol?.name === 'Handle') return;
    if (from.flags & (TypeFlags.Any | TypeFlags.Never) || to.flags & TypeFlags.Never) return;
    const key = `${typeId(from)} ${typeId(to)} ${depth === 0}`;
    if (followed.has(key)) return;
    followed.add(key);

    for (const source of settled(from)) {
      if (!(source.flags & (OBJECT | TypeFlags.TypeParameter))) continue;
      for (const target of settled(to)) {
        if (source !== target) followMember(source, target, depth);
      }
    }
  };

  const followMember = (source: ts.Type, target: ts.Type, depth: number) => {
    if (target.flags & (UNTYPED | TypeFlags.NonPrimitive)) {
      readAll(source);
      return;
    }
    if (target.flags & TypeFlags.TypeParameter) {
      const constraint = checker.getBaseConstraintOfType(target);
      if (constraint && !(constraint.flags & TypeFlags.Unknown)) {
        follow(source, constraint, depth + 1);
      }
      return;
    }
    if (!(target.flags & OBJECT)) return;

    const sourceItems = itemTypes(source);
    const targetItems = itemTypes(target);
    if (sourceItems) {
      const numbered = checker.getIndexTypeOfType(target, ts.IndexKind.Number);
      const into = targetItems ?? (numbered ? [numbered] : typeArguments(target));
      sourceItems.forEach((item, index) => {
        const slot = into[index] ?? into[0];
        if (slot) follow(item, slot, depth + 1);
      });
      return;
    }
    if (targetItems) return;

    // Two of the same generic type, such as Map
    const sourceArguments = typeArguments(source);
    if (
      sourceArguments.length > 0 &&
      (source as ts.TypeReference).target === (target as ts.TypeReference).target
    ) {
      const into = typeArguments(target);
      sourceArguments.forEach((argument, index) => follow(argument, into[index], depth + 1));
      return;
    }

    // A function passed as a callback is given the callback's arguments, and answers its caller
    const [callback] = source.getCallSignatures();
    const [caller] = target.getCallSignatures();
    if (callback && caller) {
      callback.parameters.forEach((parameter, index) => {
        const given = caller.parameters[index];
        if (given) {
          follow(checker.getTypeOfSymbol(given), checker.getTypeOfSymbol(parameter), depth + 1);
        }
      });
      const answer = caller.getReturnType();
      if (!(answer.flags & (UNTYPED | TypeFlags.Void))) {
        follow(callback.getReturnType(), answer, depth + 1);
      }
      return;
    }

    followProperties(source, target, depth, Boolean(caller));
  };

  const followProperties = (
    source: ts.Type,
    target: ts.Type,
    depth: number,
    isFunction: boolean
  ) => {
    const targets = target.getProperties();
    const indexed = checker.getIndexTypeOfType(target, ts.IndexKind.String);
    if (targets.length === 0 && !indexed && !isFunction) {
      // `{}` takes anything and says nothing of what's read
      if (depth === 0) readAll(source);
      return;
    }
    if (indexed) {
      for (const property of source.getProperties().filter(isAppProperty)) {
        if (target.getProperty(property.name)) continue;
        read(property);
        follow(checker.getTypeOfSymbol(property), indexed, depth + 1);
      }
    }
    for (const into of targets) {
      const property = checker.getPropertyOfType(source, into.name);
      if (!property || property === into || !isAppProperty(property)) continue;
      for (const declaration of into.declarations ?? []) {
        if (inApp(declaration)) {
          passOn(property, declaration);
        } else {
          // A library's own type, whose code isn't looked at
          read(property);
        }
      }
      follow(checker.getTypeOfSymbol(property), checker.getTypeOfSymbol(into), depth + 1);
    }
  };

  const passOn = (property: ts.Symbol, to: ts.Declaration) => {
    const from = sources.get(to) ?? new Set();
    sources.set(to, from);
    for (const declaration of property.declarations ?? []) {
      from.add(declaration);
    }
  };

  /** `row[key]`: the properties the key's type names, or all of them when it doesn't say */
  const readElement = (node: ts.ElementAccessExpression) => {
    const type = checker.getTypeAtLocation(node.expression);
    const key = checker.getTypeAtLocation(node.argumentExpression);
    if (itemTypes(checker.getNonNullableType(type)) || key.flags & TypeFlags.NumberLike) return;
    const names = members(key);
    if (names.every((name) => name.isStringLiteral())) {
      names.forEach((name) => readNamed(type, name.value));
    } else {
      readAll(type);
    }
  };

  /**
   * A generic function reads what its type parameters' constraints say it does, and the property
   * a `keyof` parameter is given the name of
   */
  const followTypeArguments = (
    node: ts.CallExpression | ts.NewExpression | ts.JsxOpeningLikeElement
  ) => {
    const signature = checker.getResolvedSignature(node);
    const declaration = signature?.declaration;
    if (!declaration || ts.isJSDocSignature(declaration) || !inApp(declaration)) return;
    const parameters = declaration.typeParameters ?? [];
    if (parameters.length === 0) return;
    const given = checker.getTypeArgumentsForResolvedSignature(signature) ?? [];
    parameters.forEach(({ constraint }, index) => {
      if (constraint && given[index]) follow(given[index], checker.getTypeAtLocation(constraint));
    });

    const values = ts.isJsxOpeningLikeElement(node) ? [] : (node.arguments ?? []);
    declaration.parameters.forEach(({ type }, index) => {
      const value = values[index];
      const keyed = type && value && ts.isStringLiteralLike(value) && keyOf(type);
      const of = given[parameters.findIndex(({ name }) => name.text === keyed)];
      if (keyed && of) readNamed(of, value.text);
    });
  };

  const visit = (node: ts.Node) => {
    if (ts.isTypeNode(node)) return;
    if (ts.isPropertyAccessExpression(node)) {
      readNamed(checker.getTypeAtLocation(node.expression), node.name.text);
    } else if (ts.isElementAccessExpression(node)) {
      readElement(node);
    } else if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      const name = node.propertyName ?? node.name;
      if (!node.dotDotDotToken && (ts.isIdentifier(name) || ts.isStringLiteral(name))) {
        readNamed(checker.getTypeAtLocation(node.parent), name.text);
      }
    } else if (ts.isBinaryExpression(node)) {
      const { left, operatorToken, right } = node;
      if (operatorToken.kind === ts.SyntaxKind.InKeyword && ts.isStringLiteral(left)) {
        readNamed(checker.getTypeAtLocation(right), left.text);
      } else if (operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        follow(checker.getTypeAtLocation(right), checker.getTypeAtLocation(left));
      }
    } else if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
      if (!ts.isConstTypeReference(node.type)) {
        follow(checker.getTypeAtLocation(node.expression), checker.getTypeAtLocation(node.type));
      }
    } else if (
      ts.isCallExpression(node) ||
      ts.isNewExpression(node) ||
      ts.isJsxOpeningLikeElement(node)
    ) {
      followTypeArguments(node);
    }

    // Wherever a value is expected to be of a type: an argument, a prop, an answer, a variable
    if (ts.isExpression(node) && !isPropertyName(node) && !isDestructured(node)) {
      const expected = checker.getContextualType(node);
      if (expected) follow(checker.getTypeAtLocation(node), expected);
    }
    ts.forEachChild(node, visit);
  };
  code.forEach(visit);

  // A Set goes on to what's added to it while it's being gone through
  for (const declaration of used) {
    sources.get(declaration)?.forEach((source) => used.add(source));
  }
  return used;
}

/** Every type has a number of its own, which TypeScript's declarations leave out */
const typeId = (type: ts.Type) => (type as ts.Type & { id: number }).id;

/** The type parameter a parameter takes a key of: `Row`, for `keyof Row & string` */
function keyOf(node: ts.Node): string | undefined {
  return ts.isTypeOperatorNode(node) && node.operator === ts.SyntaxKind.KeyOfKeyword
    ? node.type.getText()
    : ts.forEachChild(node, keyOf);
}

const isPropertyName = (node: ts.Node) =>
  ts.isPropertyAccessExpression(node.parent) && node.parent.name === node;

/**
 * Whether a value is taken apart where it lands, as in `const { shows } = await load()`. TypeScript
 * expects such a value to have an `any` for each name, which would count all of it as read.
 */
function isDestructured(node: ts.Expression) {
  let { parent } = node;
  while (
    ts.isAwaitExpression(parent) ||
    ts.isParenthesizedExpression(parent) ||
    ts.isConditionalExpression(parent) ||
    (ts.isBinaryExpression(parent) && /^(\?\?|\|\|)$/.test(parent.operatorToken.getText()))
  ) {
    ({ parent } = parent);
  }
  return ts.isVariableDeclaration(parent) && !parent.type && !ts.isIdentifier(parent.name);
}

interface Document {
  definition: DefinitionNode;
  file: ts.SourceFile;
  /** Where its text starts in the file */
  start: number;
}

/** The queries and fragments in the code's gql tags */
function documentsIn(code: readonly ts.SourceFile[]) {
  const documents: Document[] = [];
  for (const file of code) {
    const visit = (node: ts.Node) => {
      if (ts.isTaggedTemplateExpression(node) && node.tag.getText() === 'gql') {
        const start = node.template.getStart() + 1;
        // Spaces in place of the fragments' `${…}`, so each field stays where it is in the file
        const text = file.text
          .slice(start, node.template.end - 1)
          .replace(/\$\{[^}]*\}/g, (inserted) => inserted.replace(/[^\n]/g, ' '));
        for (const definition of parse(text).definitions) {
          documents.push({ definition, file, start });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  return documents;
}

function unusedIn(
  checker: ts.TypeChecker,
  code: readonly ts.SourceFile[],
  generated: ts.SourceFile,
  used: ReadonlySet<ts.Declaration>,
  root: string
) {
  const documents = documentsIn(code);
  const fragments = new Map<string, SelectionSetNode>();
  for (const { definition } of documents) {
    if (definition.kind === 'FragmentDefinition') {
      fragments.set(definition.name.value, definition.selectionSet);
    }
  }

  // Codegen has its own capitals and underscores: Attended_shows is Attended_ShowsFragment
  const plain = (name: string) => name.replaceAll('_', '').toLowerCase();
  const module = checker.getSymbolAtLocation(generated);
  const types = new Map(
    (module ? checker.getExportsOfModule(module) : []).map((type) => [plain(type.name), type])
  );

  const isUsed = (property: ts.Symbol) =>
    property.declarations?.some((declaration) => used.has(declaration)) ?? false;
  const usedFields = new Set<FieldNode>();

  /**
   * Matches fields to their generated types. A fragment's fields are in the types of everything
   * that spreads it too, and any of those being read is the field being used.
   */
  const match = ({ selections }: SelectionSetNode, parents: ts.Type[]) => {
    for (const selection of selections) {
      if (selection.kind === 'InlineFragment') {
        match(selection.selectionSet, parents);
      } else if (selection.kind === 'FragmentSpread') {
        const fragment = fragments.get(selection.name.value);
        if (!fragment) throw new Error(`No fragment is called ${selection.name.value}`);
        match(fragment, parents);
      } else {
        const name = responseName(selection);
        const properties = parents
          .flatMap(members)
          .flatMap((parent) => checker.getPropertyOfType(parent, name) ?? []);
        if (properties.some(isUsed)) usedFields.add(selection);
        if (selection.selectionSet) {
          match(
            selection.selectionSet,
            properties.map((property) => recordType(checker, checker.getTypeOfSymbol(property)))
          );
        }
      }
    }
  };

  // What a mutation answers with is often only there because GraphQL has it ask for something
  const checked = documents.flatMap(({ definition, ...document }) =>
    definition.kind === 'FragmentDefinition' ||
    (definition.kind === 'OperationDefinition' && definition.operation === 'query')
      ? { definition, ...document }
      : []
  );
  for (const { definition, file } of checked) {
    const name = `${definition.name?.value}${definition.kind === 'FragmentDefinition' ? 'Fragment' : 'Query'}`;
    const type = types.get(plain(name));
    if (!type) {
      throw new Error(`${file.fileName}: ${name} has no generated type. Run pnpm codegen.`);
    }
    match(definition.selectionSet, [checker.getDeclaredTypeOfSymbol(type)]);
  }

  return checked.flatMap(({ definition, file, start }) => {
    const lines = file.text.split('\n');
    const report = ({ selections }: SelectionSetNode, parent: string): UnusedField[] =>
      selections.flatMap((selection) => {
        if (selection.kind === 'FragmentSpread') return [];
        if (selection.kind === 'InlineFragment') return report(selection.selectionSet, parent);
        const name = responseName(selection);
        const line = file.getLineAndCharacterOfPosition(start + (selection.loc?.start ?? 0)).line;
        if (IGNORED.has(name) || KEEP.test(lines[line - 1])) return [];
        if (!usedFields.has(selection)) {
          const field = `${definition.name?.value}: ${parent}${name}`;
          return [{ file: path.relative(root, file.fileName), line: line + 1, field }];
        }
        return selection.selectionSet ? report(selection.selectionSet, `${parent}${name}.`) : [];
      });
    return report(definition.selectionSet, '');
  });
}

const responseName = ({ alias, name }: FieldNode) => (alias ?? name).value;

/** The type of a field's records, without the lists they're in or the null there may be instead */
function recordType(checker: ts.TypeChecker, type: ts.Type): ts.Type {
  const record = checker.getNonNullableType(type);
  return checker.isArrayType(record)
    ? recordType(checker, checker.getTypeArguments(record as ts.TypeReference)[0])
    : record;
}

if (import.meta.main) {
  const root = path.dirname(import.meta.dirname);
  const unused = findUnusedFields(root);
  for (const { file, line, field } of unused) {
    console.error(`web/${file}:${line}  ${field}`);
  }
  if (unused.length > 0) {
    console.error(
      `\nNothing reads ${unused.length === 1 ? 'this field' : `these ${unused.length} fields`}. ` +
        'Take out each one and run pnpm codegen, or say why it stays in a comment above it: ' +
        '# keep-unused: …'
    );
    process.exitCode = 1;
  }
}
