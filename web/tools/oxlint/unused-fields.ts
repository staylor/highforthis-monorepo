import type { FieldNode, SelectionSetNode } from 'graphql';
import * as ast from 'typescript/ast';
import {
  ObjectFlags,
  SignatureKind,
  TypeFlags,
  type Checker,
  type NodeHandle,
  type Symbol as Property,
  type Type,
  type TypeReference,
} from 'typescript/sync';

import { documentsIn, fieldsIn, responseName, type Document } from './documents.ts';
import { remember, type AppTypes } from './types.ts';

// Finds the fields that web's queries and fragments ask for and no code reads. A field's own name
// isn't enough to go by: a page's query is often in another file from what reads it, and many
// types have a `name`. So it asks TypeScript which declaration each `node.name` reads, and follows
// data as it's passed on to a prop, a helper's parameter or a variable of another type. A field
// is used if its declaration, or one its value ends up under, is read.
//
// Where it can't follow data, as into `JSON.stringify` or an `any`, all of that data counts as
// used. So it can miss an unused field, but seldom reports one that's read.

/** For each file that has any, its unused fields' paths, such as `Venue: venue.capacity` */
export type UnusedFields = Map<string, Set<string>>;

/** The fields to leave alone: an ID says which record it is, whether or not anything reads it */
const IGNORED = new Set(['id', '__typename']);

// How far into nested types to follow data. Some of the libraries' types never end.
const MAX_DEPTH = 14;

const OBJECT = TypeFlags.Object | TypeFlags.Intersection;
const UNTYPED = TypeFlags.Any | TypeFlags.Unknown;

/** The unused fields of an app, whose generated types are in its `types/graphql.ts` */
export function findUnusedFields(app: AppTypes): UnusedFields {
  const files = app.files.filter(({ fileName }) => !/\.(test|fixtures)\./.test(fileName));
  const generated = files.find(({ fileName }) => fileName === `${app.folder}types/graphql.ts`);
  if (!generated) {
    throw new Error(`${app.folder}types/graphql.ts is missing. Run pnpm codegen.`);
  }
  const code = files.filter(({ fileName }) => !fileName.startsWith(`${app.folder}types/`));
  return unusedIn(app.checker, code, generated, usedDeclarations(app, code));
}

const members = (type: Type) => (type.isUnionType() ? type.getTypes() : [type]);

/** A declaration's own name, since TypeScript answers with a new object for it each time */
const idOf = ({ sourceFileId, index }: NodeHandle) => `${sourceFileId} ${index}`;

/** Every property declaration in the app that code reads, or whose value ends up in one that is */
function usedDeclarations(
  { checker, declares, contextualTypes, nodeTypes, signatures }: AppTypes,
  code: readonly ast.SourceFile[]
) {
  const used = new Set<string>();
  /** For each declaration, those whose values are passed on to it */
  const sources = new Map<string, Set<string>>();
  const allRead = new Set<number>();
  const followed = new Set<string>();

  const typeOf = remember((property: Property) => checker.getTypeOfSymbol(property));
  const properties = remember(
    (type: Type) =>
      new Map(checker.getPropertiesOfType(type).map((property) => [property.name, property]))
  );
  const stringIndex = remember((type: Type) => type.getStringIndexType());
  const numberIndex = remember((type: Type) => type.getNumberIndexType());
  const callSignatures = remember((type: Type) =>
    checker.getSignaturesOfType(type, SignatureKind.Call)
  );
  const nameOf = remember((type: Type) => type.getSymbol()?.name ?? '');
  const targetOf = remember((type: Type) => (isReference(type) ? type.getTarget().id : undefined));
  const typeArguments = remember((type: Type): readonly Type[] =>
    isReference(type) ? checker.getTypeArguments(type) : []
  );
  /** What an array or a tuple holds */
  const itemTypes = remember((type: Type) =>
    isReference(type) && (checker.isArrayType(type) || checker.isTupleType(type))
      ? typeArguments(type)
      : undefined
  );

  const isAppProperty = remember((property: Property) => property.declarations.some(declares));

  const appProperties = remember((type: Type) =>
    [...properties(type).values()].filter(isAppProperty)
  );

  const read = (property?: Property) => {
    for (const declaration of property?.declarations ?? []) {
      used.add(idOf(declaration));
    }
  };

  const readNamed = (type: Type, name: string) => {
    for (const member of members(checker.getApparentType(type))) {
      read(properties(member).get(name));
    }
  };

  /** A type's members, with a promise's result in place of the promise */
  const settled = remember((type: Type): Type[] =>
    members(type).flatMap((member) => {
      const [result] =
        isReference(member) && /^Promise(Like)?$/.test(nameOf(member)) ? typeArguments(member) : [];
      return result ? settled(result) : [member];
    })
  );

  /** Counts everything in a type as read, for data that goes where it can't be followed */
  const readAll = (type: Type) => {
    for (const member of settled(type)) {
      if (allRead.has(member.id) || !(member.flags & OBJECT)) continue;
      allRead.add(member.id);
      const items = itemTypes(member);
      if (items) {
        items.forEach(readAll);
        continue;
      }
      for (const property of appProperties(member)) {
        read(property);
        readAll(typeOf(property));
      }
    }
  };

  /** Follows data of one type to where it's used as another */
  const follow = (from: Type, to: Type, depth = 0) => {
    if (from.id === to.id || depth > MAX_DEPTH) return;
    if (from.flags & (TypeFlags.Any | TypeFlags.Never) || to.flags & TypeFlags.Never) return;
    const key = `${from.id} ${to.id} ${depth === 0}`;
    if (followed.has(key)) return;
    followed.add(key);
    // A component's handle goes to helpers that take any component's, and don't read its props
    if (nameOf(from) === 'Handle') return;

    for (const source of settled(from)) {
      if (!(source.flags & (OBJECT | TypeFlags.TypeParameter))) continue;
      for (const target of settled(to)) {
        if (source.id !== target.id) followMember(source, target, depth);
      }
    }
  };

  const followMember = (source: Type, target: Type, depth: number) => {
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
      const numbered = numberIndex(target);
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
    if (sourceArguments.length > 0 && targetOf(source) === targetOf(target)) {
      const into = typeArguments(target);
      sourceArguments.forEach((argument, index) => follow(argument, into[index], depth + 1));
      return;
    }

    // A function passed as a callback is given the callback's arguments, and answers its caller
    const [callback] = callSignatures(source);
    const [caller] = callSignatures(target);
    if (callback && caller) {
      const given = caller.getParameters();
      callback.getParameters().forEach((parameter, index) => {
        if (given[index]) follow(typeOf(given[index]), typeOf(parameter), depth + 1);
      });
      const answer = caller.getReturnType();
      if (!(answer.flags & (UNTYPED | TypeFlags.Void))) {
        follow(callback.getReturnType(), answer, depth + 1);
      }
      return;
    }

    followProperties(source, target, depth, Boolean(caller));
  };

  const followProperties = (source: Type, target: Type, depth: number, isFunction: boolean) => {
    const passed = appProperties(source);
    if (passed.length === 0) return;
    const targets = properties(target);
    const indexed = stringIndex(target);
    if (targets.size === 0 && !indexed && !isFunction) {
      // `{}` takes anything and says nothing of what's read
      if (depth === 0) readAll(source);
      return;
    }
    for (const property of passed) {
      const into = targets.get(property.name);
      if (into) {
        if (into.id !== property.id) {
          passOn(property, into);
          follow(typeOf(property), typeOf(into), depth + 1);
        }
      } else if (indexed) {
        read(property);
        follow(typeOf(property), indexed, depth + 1);
      }
    }
  };

  const passOn = (property: Property, into: Property) => {
    for (const declaration of into.declarations) {
      if (declares(declaration)) {
        const to = idOf(declaration);
        const from = sources.get(to) ?? new Set();
        sources.set(to, from);
        property.declarations.forEach((source) => from.add(idOf(source)));
      } else {
        // A library's own type, whose code isn't looked at
        read(property);
      }
    }
  };

  /** `row[key]`: the properties the key's type names, or all of them when it doesn't say */
  const readElement = (node: ast.ElementAccessExpression) => {
    const type = nodeTypes(node.expression);
    const key = nodeTypes(node.argumentExpression);
    if (itemTypes(checker.getNonNullableType(type)) || key.flags & TypeFlags.NumberLike) return;
    const names = members(key).map((name) => (name.isStringLiteralType() ? name.value : undefined));
    if (names.includes(undefined)) {
      readAll(type);
    } else {
      names.forEach((name) => name !== undefined && readNamed(type, name));
    }
  };

  /**
   * A generic function reads what its type parameters' constraints say it does, and the property
   * a `keyof` parameter is given the name of
   */
  const followTypeArguments = (
    node: ast.CallExpression | ast.NewExpression | ast.JsxOpeningLikeElement
  ) => {
    const signature = signatures(node);
    if (!signature?.declaration || !declares(signature.declaration)) return;
    const declaration = signature.declaration.resolve();
    if (!declaration || !ast.isFunctionLike(declaration)) return;
    const parameters = declaration.typeParameters ?? [];
    if (parameters.length === 0) return;
    const given = checker.getTypeArgumentsForResolvedSignature(signature);
    parameters.forEach(({ constraint }, index) => {
      if (constraint && given[index]) follow(given[index], checker.getTypeAtLocation(constraint));
    });

    const values = ast.isJsxOpeningLikeElement(node) ? [] : (node.arguments ?? []);
    declaration.parameters.forEach((parameter, index) => {
      const type = 'type' in parameter ? parameter.type : undefined;
      const value = values[index];
      const keyed = type && value && ast.isStringLiteralLikeNode(value) && keyOf(type);
      const of =
        given[parameters.findIndex((typed) => 'name' in typed && typed.name.text === keyed)];
      if (keyed && of) readNamed(of, value.text);
    });
  };

  const visit = (node: ast.Node) => {
    if (ast.isTypeNode(node)) return;
    if (ast.isPropertyAccessExpression(node)) {
      readNamed(nodeTypes(node.expression), node.name.text);
    } else if (ast.isElementAccessExpression(node)) {
      readElement(node);
    } else if (ast.isBindingElement(node) && ast.isObjectBindingPattern(node.parent)) {
      const name = node.propertyName ?? node.name;
      if (!node.dotDotDotToken && name && (ast.isIdentifier(name) || ast.isStringLiteral(name))) {
        readNamed(nodeTypes(node.parent), name.text);
      }
    } else if (ast.isBinaryExpression(node)) {
      const { left, operatorToken, right } = node;
      if (operatorToken.kind === ast.SyntaxKind.InKeyword && ast.isStringLiteral(left)) {
        readNamed(nodeTypes(right), left.text);
      } else if (operatorToken.kind === ast.SyntaxKind.EqualsToken) {
        follow(nodeTypes(right), nodeTypes(left));
      }
    } else if (ast.isAsExpression(node) || ast.isSatisfiesExpression(node)) {
      if (!ast.isConstTypeReference(node.type)) {
        follow(nodeTypes(node.expression), nodeTypes(node.type));
      }
    } else if (
      ast.isCallExpression(node) ||
      ast.isNewExpression(node) ||
      ast.isJsxOpeningLikeElement(node)
    ) {
      followTypeArguments(node);
    }

    // Wherever a value is expected to be of a type: an argument, a prop, an answer, a variable
    if (ast.isExpression(node) && !isPropertyName(node) && !isDestructured(node)) {
      const expected = contextualTypes(node);
      if (expected) follow(nodeTypes(node), expected);
    }
    node.forEachChild(visit);
  };
  code.forEach(visit);

  // A Set goes on to what's added to it while it's being gone through
  for (const declaration of used) {
    sources.get(declaration)?.forEach((source) => used.add(source));
  }
  return used;
}

const isReference = (type: Type): type is TypeReference =>
  type.isObjectType() && Boolean(type.objectFlags & ObjectFlags.Reference);

/** The type parameter a parameter takes a key of: `Row`, for `keyof Row & string` */
function keyOf(node: ast.Node): string | undefined {
  return ast.isTypeOperatorNode(node) && node.operator === ast.SyntaxKind.KeyOfKeyword
    ? node.type.getText()
    : node.forEachChild(keyOf);
}

const isPropertyName = (node: ast.Node) =>
  ast.isPropertyAccessExpression(node.parent) && node.parent.name === node;

/**
 * Whether a value is taken apart where it lands, as in `const { shows } = await load()`. TypeScript
 * expects such a value to have an `any` for each name, which would count all of it as read.
 */
function isDestructured(node: ast.Expression) {
  let { parent } = node;
  while (
    ast.isAwaitExpression(parent) ||
    ast.isParenthesizedExpression(parent) ||
    ast.isConditionalExpression(parent) ||
    (ast.isBinaryExpression(parent) && /^(\?\?|\|\|)$/.test(parent.operatorToken.getText()))
  ) {
    ({ parent } = parent);
  }
  return ast.isVariableDeclaration(parent) && !parent.type && !ast.isIdentifier(parent.name);
}

/** The queries and fragments in the code's gql tags, with the file each is in */
function documentsInCode(code: readonly ast.SourceFile[]) {
  const found: { file: string; document: Document }[] = [];
  for (const file of code) {
    const visit = (node: ast.Node) => {
      if (ast.isTaggedTemplateExpression(node) && node.tag.getText() === 'gql') {
        const text = file.text.slice(node.template.getStart() + 1, node.template.end - 1);
        for (const document of documentsIn(text)) {
          found.push({ file: file.fileName, document });
        }
      }
      node.forEachChild(visit);
    };
    visit(file);
  }
  return found;
}

function unusedIn(
  checker: Checker,
  code: readonly ast.SourceFile[],
  generated: ast.SourceFile,
  used: ReadonlySet<string>
): UnusedFields {
  const documents = documentsInCode(code);
  const fragments = new Map(
    documents.flatMap(({ document }) =>
      document.type === 'Fragment' ? [[document.name, document.selectionSet] as const] : []
    )
  );

  // Codegen has its own capitals and underscores: Attended_shows is Attended_ShowsFragment
  const plain = (name: string) => name.replaceAll('_', '').toLowerCase();
  const module = checker.getSymbolAtLocation(generated);
  const types = new Map(
    (module ? checker.getExportsOfModule(module) : []).map((type) => [plain(type.name), type])
  );

  const isUsed = (property: Property) =>
    property.declarations.some((declaration) => used.has(idOf(declaration)));
  const usedFields = new Set<FieldNode>();

  /**
   * Matches fields to their generated types. A fragment's fields are in the types of everything
   * that spreads it too, and any of those being read is the field being used.
   */
  const match = ({ selections }: SelectionSetNode, parents: Type[]) => {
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
  for (const { file, document } of documents) {
    const name = `${document.name}${document.type}`;
    const type = types.get(plain(name));
    if (!type) {
      throw new Error(`${file}: ${name} has no generated type. Run pnpm codegen.`);
    }
    match(document.selectionSet, [checker.getDeclaredTypeOfSymbol(type)]);
  }

  const unused: UnusedFields = new Map();
  for (const { file, document } of documents) {
    const paths = fieldsIn(document, ({ node }) => usedFields.has(node))
      .filter(({ node }) => !usedFields.has(node) && !IGNORED.has(responseName(node)))
      .map(({ path }) => path);
    if (paths.length > 0) {
      unused.set(file, new Set([...(unused.get(file) ?? []), ...paths]));
    }
  }
  return unused;
}

/** The type of a field's records, without the lists they're in or the null there may be instead */
function recordType(checker: Checker, type: Type): Type {
  const record = checker.getNonNullableType(type);
  return isReference(record) && checker.isArrayType(record)
    ? recordType(checker, checker.getTypeArguments(record)[0])
    : record;
}
