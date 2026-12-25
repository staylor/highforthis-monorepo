import type { FieldNode, SelectionNode, SelectionSetNode } from 'graphql';
import * as ast from 'typescript/ast';
import {
  all,
  ObjectFlags,
  SymbolFlags,
  TypeFlags,
  type NodeHandle,
  type Signature,
  type Symbol as Property,
  type Type,
  type TypeReference,
} from 'typescript/sync';

import { documentsIn, fieldsIn, responseName, type Document } from './documents.ts';
import { answered, remember, type AppTypes, type Asking, type Call } from './types.ts';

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
/** The types whose data can be followed, or have members that can */
const MAY_HOLD_DATA = OBJECT | TypeFlags.Union | TypeFlags.TypeParameter;
/** The types whose apparent properties may come from an app declaration */
const MAY_HAVE_APP_PROPERTY =
  MAY_HOLD_DATA |
  TypeFlags.Index |
  TypeFlags.IndexedAccess |
  TypeFlags.Conditional |
  TypeFlags.Substitution;
const NEEDS_APPARENT =
  TypeFlags.TypeParameter |
  TypeFlags.Index |
  TypeFlags.IndexedAccess |
  TypeFlags.Conditional |
  TypeFlags.Substitution |
  TypeFlags.StringMapping;
/** The kinds of type that say what all of their properties are, where they're declared */
const DECLARED_WHOLE = SymbolFlags.Interface | SymbolFlags.Class;

/** Properties that every function shares, which `getProperty` answers with on a callable type */
const FUNCTION_PROPERTIES = new Set([
  'name',
  'length',
  'arguments',
  'caller',
  'prototype',
  'apply',
  'bind',
  'call',
  'toString',
]);

/** A declaration's own name, since TypeScript answers with a new object for it each time */
const idOf = ({ sourceFileId, index }: NodeHandle) => `${sourceFileId} ${index}`;

/** The unused fields of an app, whose generated types are in its `types/graphql.ts` */
export function findUnusedFields(app: AppTypes): UnusedFields {
  const generatedPath = `${app.folder}types/graphql.ts`;
  if (!app.fileNames.includes(generatedPath)) {
    throw new Error(`${generatedPath} is missing. Run pnpm codegen.`);
  }
  const code = app.sourceFiles(
    (name) => !name.startsWith(`${app.folder}types/`) && !/\.(test|fixtures)\./.test(name)
  );
  // Defer browser code except likely generic helpers and files mentioning GraphQL.
  // Every gql tag must be checked, even when the identifier contains a Unicode escape.
  // All files stay in the program. A single unproven read triggers the full scan.
  const likely = code.filter(
    (file) =>
      !file.fileName.includes('/public/', app.folder.length - 1) ||
      /gql|graphql|\\u| extends /.test(file.text)
  );
  const scanned = scanCode(likely);
  if (!scanned.documents.length) return new Map();
  const first = analyzeCode(app, generatedPath, likelyReads(scanned), true);
  if (first.size === 0) return first;
  return analyzeCode(app, generatedPath, likely.length === code.length ? scanned : scanCode(code));
}

/** The GraphQL documents and places in the code that may read a field, or pass data on */
interface Scanned {
  documents: { file: string; document: Document }[];
  /** A name read from a value: `show.title`, `{ title } = show` or `'title' in show` */
  reads: { from: ast.Node; name: string }[];
  /** `row[key]` */
  elements: ast.ElementAccessExpression[];
  /** A value that's given to something of another type: `a = b` or `b as A` */
  passed: { from: ast.Expression; to: ast.Node }[];
  calls: Call[];
  genericNames: Set<string>;
  /** Expressions to check for a contextual type after choosing likely reads */
  values: ast.Expression[];
  /** Expressions inside shorthand or spread object properties that `holdsData` checks */
  subValueNodes: ast.Node[];
}

/** Walks the app's ASTs once to find its gql documents and all places that read or pass data */
function scanCode(code: readonly ast.SourceFile[]): Scanned {
  const documents: { file: string; document: Document }[] = [];
  const reads: { from: ast.Node; name: string }[] = [];
  const elements: ast.ElementAccessExpression[] = [];
  const passed: { from: ast.Expression; to: ast.Node }[] = [];
  const calls: Call[] = [];
  const genericNames = new Set<string>();
  const values: ast.Expression[] = [];
  const subValueNodes: ast.Node[] = [];

  for (const file of code) {
    const visit = (node: ast.Node) => {
      if (ast.isIdentifier(node) || ast.isLiteralExpression(node)) {
        values.push(node);
        return;
      }
      if (ast.isTypeNode(node)) return;

      if (
        ast.isTaggedTemplateExpression(node) &&
        ast.isIdentifier(node.tag) &&
        node.tag.text === 'gql'
      ) {
        const open = file.text.indexOf('`', node.template.pos);
        const text = file.text.slice(open + 1, node.template.end - 1);
        for (const document of documentsIn(text, { noLocation: true })) {
          documents.push({ file: file.fileName, document });
        }
        return;
      }

      if (
        ast.isFunctionLike(node) &&
        node.typeParameters?.some(
          ({ constraint }) =>
            constraint && (ast.isTypeLiteralNode(constraint) || ast.isTypeReferenceNode(constraint))
        )
      ) {
        const named =
          ast.isArrowFunction(node) && ast.isVariableDeclaration(node.parent) ? node.parent : node;
        if ('name' in named && named.name && ast.isIdentifier(named.name)) {
          genericNames.add(named.name.text);
        }
      }

      if (ast.isPropertyAccessExpression(node)) {
        reads.push({ from: node.expression, name: node.name.text });
      } else if (ast.isElementAccessExpression(node)) {
        elements.push(node);
      } else if (ast.isBindingElement(node) && ast.isObjectBindingPattern(node.parent)) {
        const name = node.propertyName ?? node.name;
        if (!node.dotDotDotToken && name && (ast.isIdentifier(name) || ast.isStringLiteral(name))) {
          reads.push({ from: node.parent, name: name.text });
        }
      } else if (ast.isBinaryExpression(node)) {
        const { left, operatorToken, right } = node;
        if (operatorToken.kind === ast.SyntaxKind.InKeyword && ast.isStringLiteral(left)) {
          reads.push({ from: right, name: left.text });
        } else if (operatorToken.kind === ast.SyntaxKind.EqualsToken) {
          passed.push({ from: right, to: left });
        }
      } else if (ast.isAsExpression(node) || ast.isSatisfiesExpression(node)) {
        if (!ast.isConstTypeReference(node.type)) {
          passed.push({ from: node.expression, to: node.type });
        }
      } else if (
        ast.isCallExpression(node) ||
        ast.isNewExpression(node) ||
        (ast.isJsxOpeningLikeElement(node) && !isIntrinsicJsxTag(node))
      ) {
        // Imports and object properties can give a generic helper any name. Use its signature.
        calls.push(node);
      }
      if (ast.isShorthandPropertyAssignment(node)) {
        if (mayPassData(node.parent as ast.ObjectLiteralExpression)) subValueNodes.push(node.name);
      } else if (ast.isSpreadAssignment(node)) {
        if (mayPassData(node.parent as ast.ObjectLiteralExpression)) {
          subValueNodes.push(node.expression);
        }
      }
      if (ast.isExpression(node)) values.push(node);
      node.forEachChild(visit);
    };
    visit(file);
  }

  return { documents, reads, elements, passed, calls, genericNames, values, subValueNodes };
}

// A builder like thing('VideoObject', {...}) can make TypeScript instantiate a whole
// schema to infer one callback parameter or the type expected of a value in the object.
// Defer those contextual types. Direct property reads still count on the first pass.
function inBuilder(node: ast.Node): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ast.isObjectLiteralExpression(parent) && ast.isCallExpression(parent.parent)) {
      return ast.isStringLiteral(parent.parent.arguments[0]);
    }
  }
  return false;
}

/**
 * Try to establish a read for every field before asking TypeScript about the rest of the app.
 * Names only choose which expressions to try first. The same checker still has to connect each
 * read to a generated declaration. One unanswered field means we try everything, including
 * renamed helpers, computed keys and values passed through object literals.
 */
function likelyReads(scanned: Scanned): Scanned {
  const names = new Set<string>();
  const records = new Set<string>();
  for (const { document } of scanned.documents) {
    for (const { node } of fieldsIn(document, () => true)) {
      names.add(responseName(node));
      if (node.selectionSet) records.add(responseName(node));
    }
  }

  // These usually refer to Remix's route tree. Asking about pages.shows or context.params
  // can instantiate every route. A query result with the same name is checked on the full pass.
  const isRouteAccess = (node: ast.Node): boolean => {
    while (ast.isPropertyAccessExpression(node)) node = node.expression;
    return (
      ast.isIdentifier(node) &&
      (node.text === 'pages' || node.text === 'routes' || node.text === 'context')
    );
  };
  const reads = scanned.reads.filter(
    ({ from, name }) =>
      names.has(name) &&
      !isRouteAccess(from) &&
      !(ast.isObjectBindingPattern(from) && inBuilder(from))
  );
  const receivers = new Set<string>();
  for (const { from } of reads) {
    if (ast.isIdentifier(from)) receivers.add(from.text);
  }

  // For a generic helper, try a field passed by value or by name before a call like
  // adminController(users.edit, ...), whose constraint is the route map.
  const calls = scanned.calls.filter((node) => {
    if (
      !ast.isCallExpression(node) ||
      !ast.isIdentifier(node.expression) ||
      !scanned.genericNames.has(node.expression.text)
    ) {
      return false;
    }
    const [first] = node.arguments;
    if (!first) return true;
    if (ast.isStringLiteral(first)) return names.has(first.text);
    return !ast.isPropertyAccessExpression(first) || names.has(first.name.text);
  });
  const values = scanned.values.filter((node) => {
    if (ast.isIdentifier(node)) {
      if (records.has(node.text)) return true;
      const prop = node.parent;
      // For other names, try the main argument of a helper, leaving methods and
      // subsequent arguments to the full pass.
      if (
        ast.isCallExpression(prop) &&
        (prop.arguments[0] !== node || ast.isPropertyAccessExpression(prop.expression))
      ) {
        return false;
      }
      if (receivers.has(node.text)) return true;
      return (
        ast.isJsxExpression(prop) &&
        ast.isJsxAttribute(prop.parent) &&
        ast.isIdentifier(prop.parent.name) &&
        records.has(prop.parent.name.text)
      );
    }
    if (ast.isPropertyAccessExpression(node)) return records.has(node.name.text);
    if (ast.isCallExpression(node)) {
      return (
        Boolean(node.typeArguments?.length) ||
        (ast.isCallExpression(node.parent) && ast.isPropertyAccessExpression(node.expression))
      );
    }
    return ast.isElementAccessExpression(node) && ast.isNumericLiteral(node.argumentExpression);
  });
  return {
    ...scanned,
    reads,
    calls,
    values: values.filter((node) => !isRouteAccess(node)),
    passed: [],
    elements: [],
    subValueNodes: [],
  };
}

function analyzeCode(
  app: AppTypes,
  generatedPath: string,
  scanned: Scanned,
  firstPass = false
): UnusedFields {
  const { checker, declares } = app;

  // Pre-resolve global generic targets once so `type.getTarget` hits the client registry locally,
  // and fetch `types/graphql.ts` exports without loading its AST
  const [arraySymbol, readonlyArraySymbol, promiseSymbol, promiseLikeSymbol, generatedModule] =
    app.batch(
      checker.resolveName.gen('Array', SymbolFlags.Type),
      checker.resolveName.gen('ReadonlyArray', SymbolFlags.Type),
      checker.resolveName.gen('Promise', SymbolFlags.Type),
      checker.resolveName.gen('PromiseLike', SymbolFlags.Type),
      checker.getSymbolOfSourceFile.gen(generatedPath)
    );

  const [builtinTypes, moduleExports] = app.batch(
    all(
      ...[arraySymbol, readonlyArraySymbol, promiseSymbol, promiseLikeSymbol].flatMap((symbol) =>
        symbol ? [checker.getDeclaredTypeOfSymbol.gen(symbol)] : []
      )
    ),
    generatedModule
      ? checker.getExportsOfModule.gen(generatedModule)
      : answered([] as readonly Property[])
  );

  const [arrayTarget, readonlyArrayTarget, promiseTarget, promiseLikeTarget] = builtinTypes;
  const arrayTargets = new Set<number>(
    [arrayTarget?.id, readonlyArrayTarget?.id].filter((id): id is number => id !== undefined)
  );
  const promiseTargets = new Set<number>(
    [promiseTarget?.id, promiseLikeTarget?.id].filter((id): id is number => id !== undefined)
  );

  // Only check how an expression is passed on if this pass needs its type.
  const values = scanned.values.filter(
    (node) => mayPassData(node) && mayHoldDataAst(node) && (!firstPass || !inBuilder(node))
  );
  const nodeSet = new Set<ast.Node>();

  // For a direct read, TypeScript already knows the symbol at the name in show.title.
  // Ask for those symbols together. Patterns and `in` still need the receiver's type,
  // as does the full pass, which checks each member of a union separately.
  const direct: ast.Node[] = [];
  const reads: Scanned['reads'] = [];
  for (const read of scanned.reads) {
    const { from } = read;
    const access = from.parent;
    if (firstPass && ast.isPropertyAccessExpression(access) && access.expression === from) {
      direct.push(access.name);
    } else {
      reads.push(read);
      nodeSet.add(from);
    }
  }
  for (const node of scanned.elements) {
    nodeSet.add(node.expression);
    nodeSet.add(node.argumentExpression);
  }
  for (const { from, to } of scanned.passed) {
    nodeSet.add(from);
    nodeSet.add(to);
  }
  for (const node of values) nodeSet.add(node);
  for (const node of scanned.subValueNodes) nodeSet.add(node);

  const symbols = direct.length ? checker.getSymbolAtLocation(direct) : [];
  const types = app.nodeTypes(nodeSet);
  const typeAt = (node: ast.Node) => types.get(node) as Type;

  const inlineLiteralTypeIds = new Set<number>();
  const markInlineLiterals = (node: ast.Node) => {
    if (ast.isParenthesizedExpression(node)) {
      markInlineLiterals(node.expression);
      return;
    }
    if (ast.isObjectLiteralExpression(node)) {
      const { parent } = node;
      if (
        !ast.isVariableDeclaration(parent) &&
        !(
          ast.isBinaryExpression(parent) && parent.operatorToken.kind === ast.SyntaxKind.EqualsToken
        ) &&
        !ast.isExportAssignment(parent)
      ) {
        const type = types.get(node);
        if (type) inlineLiteralTypeIds.add(type.id);
      }
      for (const property of node.properties) {
        if (ast.isPropertyAssignment(property)) markInlineLiterals(property.initializer);
      }
    } else if (ast.isArrayLiteralExpression(node)) {
      node.elements.forEach(markInlineLiterals);
    }
  };
  values.forEach(markInlineLiterals);

  const used = new Set<string>();
  /** For each declaration, those whose values are passed on to it */
  const sources = new Map<string, Set<string>>();
  const allRead = new Set<number>();
  const followed = new Map<string, number>();

  const read = (property?: Property) => {
    for (const declaration of property?.declarations ?? []) {
      used.add(idOf(declaration));
    }
  };

  symbols.forEach(read);

  const typeOf = remember((property: Property) => checker.getTypeOfSymbol.gen(property));
  /** Asks for the types of many properties in one `getTypesOfSymbols` request */
  const typesOf = function* (props: readonly Property[]): Asking<Type[]> {
    const unique: Property[] = [];
    const waiting: Property[] = [];
    const seen = new Set<Property>();
    for (const property of props) {
      if (typeOf.answers.has(property) || seen.has(property)) continue;
      seen.add(property);
      if (typeOf.asking.has(property)) {
        waiting.push(property);
      } else {
        typeOf.asking.add(property);
        unique.push(property);
      }
    }
    if (unique.length > 0) {
      const fetched =
        unique.length === 1
          ? [yield* checker.getTypeOfSymbol.gen(unique[0])]
          : yield* checker.getTypeOfSymbol.gen(unique);
      for (let index = 0; index < unique.length; index++) {
        typeOf.answers.set(unique[index], fetched[index]);
      }
    }
    if (waiting.length > 0) {
      while (waiting.some((property) => !typeOf.answers.has(property))) yield [];
    }
    return props.map((property) => typeOf.answers.get(property) as Type);
  };

  /** The types whose every property is known */
  const listed = new Map<number, Map<string, Property>>();
  /** Every property of a type. A library's type can have hundreds, so this is for the app's. */
  const properties = remember(function* (type: Type) {
    const found = yield* type.getProperties.gen();
    const named = new Map(found.map((property) => [property.name, property]));
    listed.set(type.id, named);
    return named;
  });
  /** One property of a type, without asking for the rest of them */
  const propertyOf = remember(
    function* (type: Type, name: string) {
      const named = listed.get(type.id);
      return named ? named.get(name) : yield* type.getProperty.gen(name);
    },
    (type, name) => `${type.id} ${name}`
  );
  const membersOf = remember(function* (type: Type): Asking<readonly Type[]> {
    return type.isUnionType() ? ((yield* type.getTypes.gen()) ?? []) : [type];
  });
  const stringIndex = remember((type: Type) => type.getStringIndexType.gen());
  const numberIndex = remember((type: Type) => type.getNumberIndexType.gen());
  const callSignatures = remember((type: Type) => type.getCallSignatures.gen());
  const symbolOf = remember((type: Type) => type.getSymbol.gen());
  const nameOf = function* (type: Type) {
    return (yield* symbolOf(type))?.name ?? '';
  };
  const targetOf = remember(function* (type: Type) {
    return isReference(type) ? (yield* type.getTarget.gen()).id : undefined;
  });
  const typeArguments = remember(function* (type: Type): Asking<readonly Type[]> {
    return isReference(type) ? yield* checker.getTypeArguments.gen(type) : [];
  });
  const isArrayType = function* (type: Type): Asking<boolean> {
    if (!isReference(type)) return false;
    const targetId = yield* targetOf(type);
    return targetId !== undefined && arrayTargets.has(targetId);
  };
  /** What an array or a tuple holds */
  const itemTypes = remember(function* (type: Type) {
    return type.isTupleType() || (yield* isArrayType(type))
      ? yield* typeArguments(type)
      : undefined;
  });

  const isLibraryDeclared = (type: Type, symbol?: Property) => {
    if (!symbol || symbol.declarations.length === 0 || symbol.declarations.some(declares)) {
      return false;
    }
    if (symbol.flags & DECLARED_WHOLE) return true;
    return Boolean(
      symbol.flags & SymbolFlags.TypeLiteral &&
      type.isObjectType() &&
      !(type.objectFlags & ObjectFlags.Mapped)
    );
  };

  const isPureLibraryObject = remember(function* (type: Type): Asking<boolean> {
    if (
      !type.isClassOrInterface() &&
      !isReference(type) &&
      !(
        type.isObjectType() &&
        !(type.objectFlags & (ObjectFlags.ObjectLiteral | ObjectFlags.Mapped))
      )
    ) {
      return false;
    }
    if ((yield* typeArguments(type)).length > 0) return false;
    return isLibraryDeclared(type, yield* symbolOf(type));
  });

  /** The properties of a type that the app declares. A library's own interface or class has none. */
  const appProperties = remember(function* (type: Type): Asking<Property[]> {
    if (type.isIntersectionType()) {
      const parts = (yield* type.getTypes.gen()) ?? [];
      const found = (yield* all(...parts.map(appProperties))).flat();
      if (found.length <= 1) return found;
      const byName = new Map<string, Property>();
      const duplicates = new Set<string>();
      for (const property of found) {
        if (byName.has(property.name)) duplicates.add(property.name);
        else byName.set(property.name, property);
      }
      if (duplicates.size > 0) {
        const merged = yield* all(...[...duplicates].map((name) => propertyOf(type, name)));
        for (const property of merged) if (property) byName.set(property.name, property);
      }
      return [...byName.values()];
    }
    if (
      type.isClassOrInterface() ||
      isReference(type) ||
      (type.isObjectType() &&
        !(type.objectFlags & (ObjectFlags.ObjectLiteral | ObjectFlags.Mapped)))
    ) {
      const symbol = yield* symbolOf(type);
      if (isLibraryDeclared(type, symbol)) return [];
    }
    const named = yield* properties(type);
    return [...named.values()].filter((property) => property.declarations.some(declares));
  });

  /** The members of a type whose properties may come from an app declaration */
  const apparent = remember(function* (type: Type) {
    const list = yield* membersOf(type);
    const resolved = yield* all(
      ...list.map(function* (member): Asking<readonly Type[]> {
        if (!(member.flags & MAY_HAVE_APP_PROPERTY)) return [];
        if (member.flags & NEEDS_APPARENT) {
          return yield* membersOf(yield* member.getApparentType.gen());
        }
        return [member];
      })
    );
    return resolved.flat();
  });

  const readNamed = function* (type: Type, names: readonly string[]): Asking {
    if (!(type.flags & MAY_HAVE_APP_PROPERTY)) return;
    const from = yield* apparent(type);
    if (from.length === 0) return;
    const libraryFlags = yield* all(...from.map(isPureLibraryObject));
    const appMembers = from.filter((_, index) => !libraryFlags[index]);
    if (appMembers.length === 0) return;
    (yield* all(
      ...appMembers.flatMap((member) => names.map((name) => propertyOf(member, name)))
    )).forEach(read);
  };

  /** A type's members, with a promise's result in place of the promise */
  const settled = remember(function* (type: Type): Asking<Type[]> {
    const settling = (yield* membersOf(type)).map(function* (member): Asking<Type[]> {
      if (!isReference(member)) return [member];
      const targetId = yield* targetOf(member);
      if (targetId === undefined || !promiseTargets.has(targetId)) return [member];
      const [result] = yield* typeArguments(member);
      return result ? yield* settled(result) : [member];
    });
    return (yield* all(...settling)).flat();
  });

  /** Counts everything in a type as read, for data that goes where it can't be followed */
  const readAll = function* (type: Type): Asking {
    const unread = (yield* settled(type)).filter(
      ({ id, flags }) => Boolean(flags & OBJECT) && !allRead.has(id)
    );
    if (unread.length === 0) return;
    unread.forEach(({ id }) => allRead.add(id));
    yield* all(
      ...unread.map(function* (member): Asking {
        const items = yield* itemTypes(member);
        if (items) {
          yield* all(...items.map(readAll));
          return;
        }
        const inside = yield* appProperties(member);
        if (inside.length === 0) return;
        inside.forEach(read);
        const propTypes = yield* typesOf(inside);
        yield* all(...propTypes.filter(({ flags }) => Boolean(flags & MAY_HOLD_DATA)).map(readAll));
      })
    );
  };

  const canFollow = (from: Type, to: Type, depth = 0) =>
    from.id !== to.id &&
    depth <= MAX_DEPTH &&
    !(from.flags & (TypeFlags.Any | TypeFlags.Never)) &&
    !(to.flags & TypeFlags.Never) &&
    Boolean(from.flags & MAY_HOLD_DATA);

  /** Follows data of one type to where it's used as another */
  const follow = function* (from: Type, to: Type, depth = 0): Asking {
    if (!canFollow(from, to, depth)) return;
    // A shallower visit has more depth left and covers the same work, including cycles.
    const key = `${from.id} ${to.id}`;
    const previous = followed.get(key);
    if (previous !== undefined && previous <= depth) return;
    followed.set(key, depth);
    // A component's handle goes to helpers that take any component's, and don't read its props
    if ((from.isClassOrInterface() || isReference(from)) && (yield* nameOf(from)) === 'Handle') {
      return;
    }

    const [source, rawTarget] = yield* all(settled(from), settled(to));
    const activeSources = source.filter(({ flags }) =>
      Boolean(flags & (OBJECT | TypeFlags.TypeParameter))
    );
    const target = rawTarget.filter(({ flags }) =>
      Boolean(flags & (OBJECT | TypeFlags.TypeParameter | UNTYPED | TypeFlags.NonPrimitive))
    );
    if (activeSources.length === 0 || target.length === 0) return;
    if (target.length > 8) {
      yield* all(...activeSources.map((member) => followUnion(member, target, depth)));
      return;
    }
    yield* all(
      ...activeSources.flatMap((member) =>
        target.filter(({ id }) => id !== member.id).map((into) => followMember(member, into, depth))
      )
    );
  };

  /** A plain record can only pass on its properties. Check callbacks and generic types in full. */
  const isReadRecord = function* (source: Type): Asking<boolean> {
    if (!source.isObjectType() || isReference(source)) return false;
    if ((yield* callSignatures(source)).length > 0) return false;
    const props = yield* appProperties(source);
    const types = yield* typesOf(props);
    return props.every((prop, index) => isFullyReadLeaf(prop, types[index]));
  };

  /** Try like shapes first. One array match can settle every field before we try a thousand records. */
  const followUnion = function* (source: Type, target: Type[], depth: number): Asking {
    const items = yield* itemTypes(source);
    const early: Type[] = [];
    const rest: Type[] = [];
    for (const into of target) {
      if (into.id === source.id) continue;
      // settled() already resolved each reference. This only decides the order of work.
      const id = targetOf.answers.get(into);
      const tryFirst = items ? id !== undefined && arrayTargets.has(id) : early.length === 0;
      if (tryFirst) early.push(into);
      else rest.push(into);
    }
    yield* all(...early.map((into) => followMember(source, into, depth)));
    if (!rest.length) return;
    // Unread fields, nested records, callbacks and generic arguments still need every branch.
    const read = yield* all(...(items ?? [source]).map(isReadRecord));
    if (read.every(Boolean)) return;
    yield* all(...rest.map((into) => followMember(source, into, depth)));
  };

  const signatureParameters = remember((signature: Signature) => signature.getParameters.gen());
  const signatureReturn = remember((signature: Signature) => signature.getReturnType.gen());

  const followMember = function* (source: Type, target: Type, depth: number): Asking {
    if (target.flags & (UNTYPED | TypeFlags.NonPrimitive)) {
      yield* readAll(source);
      return;
    }
    if (target.flags & TypeFlags.TypeParameter) {
      const constraint = yield* checker.getBaseConstraintOfType.gen(target);
      if (constraint && !(constraint.flags & TypeFlags.Unknown)) {
        yield* follow(source, constraint, depth + 1);
      }
      return;
    }
    if (!(target.flags & OBJECT)) return;

    const sourceItems = yield* itemTypes(source);
    if (sourceItems) {
      if (!sourceItems.some(({ flags }) => Boolean(flags & MAY_HOLD_DATA))) return;
      const targetItems = yield* itemTypes(target);
      const numbered = targetItems ? undefined : yield* numberIndex(target);
      const into = targetItems ?? (numbered ? [numbered] : yield* typeArguments(target));
      yield* all(
        ...sourceItems.flatMap((item, index) => {
          const slot = into[index] ?? into[0];
          return slot && canFollow(item, slot, depth + 1) ? [follow(item, slot, depth + 1)] : [];
        })
      );
      return;
    }
    if (yield* itemTypes(target)) return;

    // Two of the same generic type, such as Map
    const sourceArguments = yield* typeArguments(source);
    if (sourceArguments.length > 0 && (yield* targetOf(source)) === (yield* targetOf(target))) {
      const into = yield* typeArguments(target);
      yield* all(
        ...sourceArguments.flatMap((argument, index) =>
          into[index] && canFollow(argument, into[index], depth + 1)
            ? [follow(argument, into[index], depth + 1)]
            : []
        )
      );
      return;
    }

    // A function passed as a callback is given the callback's arguments, and answers its caller
    const [callback] =
      source.isObjectType() && source.objectFlags & ObjectFlags.ObjectLiteral
        ? [undefined]
        : yield* callSignatures(source);
    if (callback) {
      const [caller] = yield* callSignatures(target);
      if (caller) {
        yield* followCallback(callback, caller, depth);
        return;
      }
    }
    yield* followProperties(source, target, depth);
  };

  const followCallback = function* (callback: Signature, caller: Signature, depth: number): Asking {
    const [given, taken] = yield* all(signatureParameters(caller), signatureParameters(callback));
    const count = Math.min(taken.length, given.length);
    const parameters =
      count > 0
        ? [
            (function* (): Asking {
              const parameterTypes = yield* typesOf([
                ...given.slice(0, count),
                ...taken.slice(0, count),
              ]);
              yield* all(
                ...Array.from({ length: count }, (_, index) =>
                  follow(parameterTypes[index], parameterTypes[count + index], depth + 1)
                )
              );
            })(),
          ]
        : [];
    const followAnswer = function* (): Asking {
      const answer = yield* signatureReturn(caller);
      if (!(answer.flags & (UNTYPED | TypeFlags.Void))) {
        yield* follow(yield* signatureReturn(callback), answer, depth + 1);
      }
    };
    yield* all(...parameters, followAnswer());
  };

  const isInlineLiteralOwnProperty = (property: Property) =>
    property.declarations.length > 0 &&
    property.declarations.every(
      ({ kind }) =>
        kind === ast.SyntaxKind.PropertyAssignment ||
        kind === ast.SyntaxKind.ShorthandPropertyAssignment
    );

  const isFreshObjectLiteral = (type: Type) =>
    inlineLiteralTypeIds.has(type.id) ||
    (type.isObjectType() && Boolean(type.objectFlags & ObjectFlags.FreshLiteral));

  const hasDeepData = function* (type: Type): Asking<boolean> {
    if (!(type.flags & MAY_HOLD_DATA)) return false;
    const items = yield* itemTypes(type);
    return items ? items.some(({ flags }) => Boolean(flags & MAY_HOLD_DATA)) : true;
  };

  const isFullyReadLeaf = (property: Property, propType: Type) =>
    !(propType.flags & MAY_HOLD_DATA) &&
    property.declarations.length > 0 &&
    property.declarations.every((declaration) => used.has(idOf(declaration)));

  const followProperties = function* (source: Type, target: Type, depth: number): Asking {
    let passed = yield* appProperties(source);
    if (passed.length === 0) return;
    let fromTypes = yield* typesOf(passed);
    // The first pass hasn't classified inline literals. Leave their own leaf properties
    // out of the proof until we know whether they can receive a field from elsewhere.
    if (firstPass || isFreshObjectLiteral(source)) {
      // An inline object literal's own primitive properties can never receive a field from elsewhere
      const deepFlags = yield* all(...fromTypes.map(hasDeepData));
      const keptProps: Property[] = [];
      const keptTypes: Type[] = [];
      for (let index = 0; index < passed.length; index++) {
        if (deepFlags[index] || !isInlineLiteralOwnProperty(passed[index])) {
          keptProps.push(passed[index]);
          keptTypes.push(fromTypes[index]);
        }
      }
      if (keptProps.length === 0) return;
      passed = keptProps;
      fromTypes = keptTypes;
    }
    if (
      passed.every((property, index) => isFullyReadLeaf(property, fromTypes[index])) &&
      (yield* isPureLibraryObject(target))
    ) {
      return;
    }
    // Asked for by name, a function answers with every function's `name` and `length` too
    const checkFunction = passed.some(({ name }) => FUNCTION_PROPERTIES.has(name));
    const [indexed, callers] = yield* all(
      stringIndex(target),
      checkFunction ? callSignatures(target) : answered(undefined)
    );
    const isFunction = Boolean(callers?.length);
    const listing = isFunction ? yield* properties(target) : undefined;
    const taking = listing
      ? passed.map(({ name }) => listing.get(name))
      : yield* all(...passed.map(({ name }) => propertyOf(target, name)));
    if (!indexed && !taking.some(Boolean)) {
      // `{}` takes anything and says nothing of what's read
      if (
        depth === 0 &&
        !(checkFunction ? isFunction : (yield* callSignatures(target)).length > 0) &&
        (yield* properties(target)).size === 0
      ) {
        yield* readAll(source);
      }
      return;
    }
    const intoToFetch: Property[] = [];
    for (let index = 0; index < passed.length; index++) {
      const into = taking[index];
      if (into && into !== passed[index] && fromTypes[index].flags & MAY_HOLD_DATA) {
        intoToFetch.push(into);
      }
    }
    if (intoToFetch.length > 0) yield* typesOf(intoToFetch);

    const nextFollows: Asking[] = [];
    for (let index = 0; index < passed.length; index++) {
      const property = passed[index];
      const from = fromTypes[index];
      const into = taking[index];
      if (into) {
        if (into === property) continue;
        passOn(property, into);
        if (from.flags & MAY_HOLD_DATA) {
          const to = typeOf.answers.get(into) as Type;
          if (canFollow(from, to, depth + 1)) nextFollows.push(follow(from, to, depth + 1));
        }
      } else if (indexed) {
        read(property);
        if (canFollow(from, indexed, depth + 1)) nextFollows.push(follow(from, indexed, depth + 1));
      }
    }
    if (nextFollows.length > 0) yield* all(...nextFollows);
  };

  const passOn = (property: Property, into: Property) => {
    for (const declaration of into.declarations) {
      if (declares(declaration)) {
        const to = idOf(declaration);
        let from = sources.get(to);
        if (!from) {
          from = new Set();
          sources.set(to, from);
        }
        property.declarations.forEach((source) => from!.add(idOf(source)));
      } else {
        // A library's own type, whose code isn't looked at
        read(property);
      }
    }
  };

  /** `row[key]`: the properties the key's type names, or all of them when it doesn't say */
  const readElement = function* (node: ast.ElementAccessExpression): Asking {
    const type = typeAt(node.expression);
    const key = typeAt(node.argumentExpression);
    if (key.flags & TypeFlags.NumberLike) return;
    if (yield* itemTypes(yield* type.getNonNullableType.gen())) return;
    const names = (yield* membersOf(key)).map((name) =>
      name.isStringLiteralType() ? name.value : undefined
    );
    if (names.every((name) => name !== undefined)) {
      yield* readNamed(type, names);
    } else {
      yield* readAll(type);
    }
  };

  /**
   * A generic function reads what its type parameters' constraints say it does, and the property
   * a `keyof` parameter is given the name of
   */
  const followTypeArguments = function* (node: Call, signature?: Signature): Asking {
    if (!signature?.declaration || !declares(signature.declaration)) return;
    const declaration = signature.declaration.resolve();
    if (!declaration || !ast.isFunctionLike(declaration)) return;
    const parameters = declaration.typeParameters ?? [];
    if (parameters.length === 0) return;
    const given = yield* checker.getTypeArgumentsForResolvedSignature.gen(signature);
    yield* all(
      ...parameters.flatMap(({ constraint }, index): Asking[] =>
        constraint && given[index]
          ? [
              (function* (): Asking {
                yield* follow(given[index], yield* checker.getTypeAtLocation.gen(constraint));
              })(),
            ]
          : []
      )
    );

    const values = ast.isJsxOpeningLikeElement(node) ? [] : (node.arguments ?? []);
    for (const [index, parameter] of declaration.parameters.entries()) {
      const type = 'type' in parameter ? parameter.type : undefined;
      const value = values[index];
      const keyed = type && value && ast.isStringLiteralLikeNode(value) && keyOf(type);
      const of =
        given[parameters.findIndex((typed) => 'name' in typed && typed.name.text === keyed)];
      if (keyed && of) yield* readNamed(of, [value.text]);
    }
  };

  /** Whether a value that's written out where it's passed has data in it. Text and numbers aren't. */
  const holdsData = (node: ast.Node): boolean => {
    if (ast.isParenthesizedExpression(node) || ast.isNonNullExpression(node)) {
      return holdsData(node.expression);
    }
    if (ast.isObjectLiteralExpression(node)) {
      return node.properties.some((property) =>
        ast.isPropertyAssignment(property)
          ? holdsData(property.initializer)
          : ast.isShorthandPropertyAssignment(property)
            ? holdsData(property.name)
            : !ast.isSpreadAssignment(property) || holdsData(property.expression)
      );
    }
    if (ast.isArrayLiteralExpression(node)) return node.elements.some(holdsData);
    if (ast.isLiteralExpression(node) || ast.isTemplateExpression(node)) return false;
    if (isUntypedFunction(node)) return false;
    const type = types.get(node);
    return !type || Boolean(type.flags & MAY_HOLD_DATA);
  };

  const data = values.filter(
    (node) => Boolean(typeAt(node).flags & MAY_HOLD_DATA) && holdsData(node)
  );

  const called = new Map<ast.Node, Signature | undefined>();
  const expected = new Map<ast.Node, Type | undefined>();
  if (scanned.calls.length > 0 || data.length > 0) {
    const combined = app.batch(
      ...scanned.calls.map((node) => checker.getResolvedSignature.gen(node)),
      ...data.map((node) => checker.getContextualType.gen(node))
    );
    for (let index = 0; index < scanned.calls.length; index++) {
      called.set(scanned.calls[index], combined[index] as Signature | undefined);
    }
    const offset = scanned.calls.length;
    for (let index = 0; index < data.length; index++) {
      expected.set(data[index], combined[offset + index] as Type | undefined);
    }
  }

  const fragments = new Map(
    scanned.documents.flatMap(({ document }) =>
      document.type === 'Fragment' ? [[document.name, document.selectionSet] as const] : []
    )
  );
  // Codegen has its own capitals and underscores: Attended_shows is Attended_ShowsFragment
  const plain = (name: string) => name.replaceAll('_', '').toLowerCase();
  const exportedTypes = new Map(moduleExports.map((type) => [plain(type.name), type]));
  const fieldProperties = new Map<FieldNode, Property[]>();

  /** The type of a field's records, without the lists they're in or the null there may be instead */
  const recordType = remember(function* (type: Type): Asking<Type> {
    const record = type.isObjectType() ? type : yield* type.getNonNullableType.gen();
    return (yield* isArrayType(record))
      ? yield* recordType((yield* typeArguments(record))[0])
      : record;
  });

  /**
   * Matches fields to their generated types. A fragment's fields are in the types of everything
   * that spreads it too, and any of those being read is the field being used.
   */
  const match = function* ({ selections }: SelectionSetNode, parents: readonly Type[]): Asking {
    const from = (yield* all(...parents.map(membersOf))).flat();
    // Generated records usually spell out all the selected fields. Ask for the
    // whole record once, including when several fragments select from it.
    if (firstPass) yield* all(...from.map(properties));
    yield* all(...selections.map((selection) => matchSelection(selection, from)));
  };

  const matchSelection = function* (selection: SelectionNode, parents: readonly Type[]): Asking {
    if (selection.kind === 'InlineFragment') {
      yield* match(selection.selectionSet, parents);
      return;
    }
    if (selection.kind === 'FragmentSpread') {
      const fragment = fragments.get(selection.name.value);
      if (!fragment) throw new Error(`No fragment is called ${selection.name.value}`);
      yield* match(fragment, parents);
      return;
    }
    const name = responseName(selection);
    const found = firstPass
      ? parents.map((parent) => listed.get(parent.id)?.get(name))
      : yield* all(...parents.map((parent) => propertyOf(parent, name)));
    const props = found.flatMap((property) => property ?? []);
    if (props.length > 0) {
      const existing = fieldProperties.get(selection);
      fieldProperties.set(selection, existing ? [...existing, ...props] : props);
    }
    if (selection.selectionSet && props.length > 0) {
      const propTypes = yield* typesOf(props);
      const records = yield* all(...propTypes.map(recordType));
      yield* match(selection.selectionSet, records);
    }
  };

  const documentTasks = scanned.documents.map(({ file, document }) => {
    const name = `${document.name}${document.type}`;
    const type = exportedTypes.get(plain(name));
    if (!type) {
      throw new Error(`${file}: ${name} has no generated type. Run pnpm codegen.`);
    }
    return (function* (): Asking {
      yield* match(document.selectionSet, [yield* checker.getDeclaredTypeOfSymbol.gen(type)]);
    })();
  });

  // Resolve each receiver and its union members once for all the fields read from it.
  const readsByType = new Map<Type, Set<string>>();
  const rootTasks: Asking[] = [];
  for (const { from, name } of reads) {
    const type = typeAt(from);
    if (!(type.flags & MAY_HAVE_APP_PROPERTY)) continue;
    let names = readsByType.get(type);
    if (!names) {
      names = new Set();
      readsByType.set(type, names);
    }
    names.add(name);
  }
  for (const [type, names] of readsByType) rootTasks.push(readNamed(type, [...names]));
  for (const element of scanned.elements) rootTasks.push(readElement(element));
  const seenRootFollows = new Set<string>();
  const addRootFollow = (from: Type, to?: Type) => {
    if (!to || !canFollow(from, to, 0)) return;
    const key = `${from.id} ${to.id}`;
    if (!seenRootFollows.has(key)) {
      seenRootFollows.add(key);
      rootTasks.push(follow(from, to));
    }
  };
  for (const { from, to } of scanned.passed) addRootFollow(typeAt(from), typeAt(to));
  for (const node of scanned.calls) rootTasks.push(followTypeArguments(node, called.get(node)));
  for (const node of data) addRootFollow(typeAt(node), expected.get(node));
  rootTasks.push(...documentTasks);

  if (rootTasks.length > 0) app.batch(...rootTasks);

  // A Set goes on to what's added to it while it's being gone through
  for (const declaration of used) {
    sources.get(declaration)?.forEach((source) => used.add(source));
  }

  const isUsed = (property: Property) =>
    property.declarations.some((declaration) => used.has(idOf(declaration)));
  const usedFields = new Set<FieldNode>();
  for (const [field, props] of fieldProperties) {
    if (props.some(isUsed)) usedFields.add(field);
  }

  const unused: UnusedFields = new Map();
  for (const { file, document } of scanned.documents) {
    // Even an ignored alias like `id` can have reportable children in the full analysis.
    const paths = fieldsIn(document, ({ node }) => firstPass || usedFields.has(node))
      .filter(({ node }) => !usedFields.has(node) && !IGNORED.has(responseName(node)))
      .map(({ path }) => path);
    if (paths.length > 0) {
      unused.set(file, new Set([...(unused.get(file) ?? []), ...paths]));
    }
  }
  return unused;
}

const isReference = (type: Type): type is TypeReference =>
  type.isObjectType() && Boolean(type.objectFlags & ObjectFlags.Reference);

const isIntrinsicJsxTag = (opening: ast.JsxOpeningLikeElement) =>
  ast.isIdentifier(opening.tagName) &&
  opening.tagName.text.charCodeAt(0) >= 97 &&
  opening.tagName.text.charCodeAt(0) <= 122;

/**
 * Whether a function takes its types from where it's passed to. Then there's nothing to follow into
 * it: what it's given is already of the type it takes, and what it answers with is a value that's
 * expected to be of a type itself.
 */
const isUntypedFunction = (node: ast.Node) =>
  (ast.isArrowFunction(node) || ast.isFunctionExpression(node)) &&
  !node.type &&
  !node.typeParameters &&
  node.parameters.every(({ type }) => !type);

/** The type parameter a parameter takes a key of: `Row`, for `keyof Row & string` */
function keyOf(node: ast.Node): string | undefined {
  if (ast.isTypeOperatorNode(node) && node.operator === ast.SyntaxKind.KeyOfKeyword) {
    return ast.isTypeReferenceNode(node.type) && ast.isIdentifier(node.type.typeName)
      ? node.type.typeName.text
      : node.type.getText();
  }
  return node.forEachChild(keyOf);
}

function enclosingFunctionMayProvideReturnContext(fn: ast.Node): boolean {
  if ('type' in fn && fn.type) return true;
  if (ast.isArrowFunction(fn) || ast.isFunctionExpression(fn)) {
    return mayPassData(fn);
  }
  if (ast.isMethodDeclaration(fn) || ast.isGetAccessorDeclaration(fn)) {
    const container = fn.parent;
    return ast.isObjectLiteralExpression(container) && mayPassData(container);
  }
  return false;
}

function findEnclosingFunction(node: ast.Node): ast.Node | undefined {
  let current = node.parent;
  while (current) {
    if (ast.isFunctionLike(current)) return current;
    current = current.parent;
  }
  return undefined;
}

/** Whether a written-out expression could hold a record, going by its syntax alone */
function mayHoldDataAst(node: ast.Node): boolean {
  if (ast.isParenthesizedExpression(node) || ast.isNonNullExpression(node)) {
    return mayHoldDataAst(node.expression);
  }
  if (ast.isAsExpression(node) || ast.isSatisfiesExpression(node)) {
    return mayHoldDataAst(node.expression);
  }
  if (ast.isObjectLiteralExpression(node)) {
    return node.properties.some((property) =>
      ast.isPropertyAssignment(property)
        ? mayHoldDataAst(property.initializer)
        : ast.isShorthandPropertyAssignment(property) ||
          ast.isSpreadAssignment(property) ||
          ast.isGetAccessorDeclaration(property)
    );
  }
  if (ast.isArrayLiteralExpression(node)) return node.elements.some(mayHoldDataAst);
  if (
    ast.isLiteralExpression(node) ||
    ast.isTemplateExpression(node) ||
    ast.isPrefixUnaryExpression(node) ||
    ast.isPostfixUnaryExpression(node) ||
    ast.isTypeOfExpression(node) ||
    ast.isVoidExpression(node) ||
    ast.isDeleteExpression(node) ||
    ast.isJsxElement(node) ||
    ast.isJsxSelfClosingElement(node) ||
    ast.isJsxFragment(node) ||
    isUntypedFunction(node)
  ) {
    return false;
  }
  if (ast.isBinaryExpression(node)) {
    const kind = node.operatorToken.kind;
    return (
      kind === ast.SyntaxKind.QuestionQuestionToken ||
      kind === ast.SyntaxKind.BarBarToken ||
      kind === ast.SyntaxKind.AmpersandAmpersandToken ||
      kind === ast.SyntaxKind.EqualsToken ||
      kind === ast.SyntaxKind.CommaToken
    );
  }
  return true;
}

/** Whether an expression's value may receive a contextual type where it lands, by syntax alone */
function mayPassData(node: ast.Expression): boolean {
  const { parent } = node;
  if (
    ast.isTemplateExpression(node) ||
    ast.isJsxElement(node) ||
    ast.isJsxSelfClosingElement(node) ||
    ast.isJsxFragment(node) ||
    ast.isLiteralExpression(node)
  ) {
    return false;
  }
  if (
    ast.isExpressionStatement(parent) ||
    ast.isIfStatement(parent) ||
    ast.isWhileStatement(parent) ||
    ast.isDoStatement(parent) ||
    ast.isForStatement(parent) ||
    ast.isForInStatement(parent) ||
    ast.isForOfStatement(parent) ||
    ast.isSwitchStatement(parent) ||
    ast.isThrowStatement(parent) ||
    ast.isTemplateSpan(parent) ||
    ast.isTaggedTemplateExpression(parent) ||
    ast.isPrefixUnaryExpression(parent) ||
    ast.isPostfixUnaryExpression(parent) ||
    ast.isTypeOfExpression(parent) ||
    ast.isVoidExpression(parent) ||
    ast.isDeleteExpression(parent) ||
    ast.isElementAccessExpression(parent) ||
    ast.isPropertyAccessExpression(parent) ||
    ast.isImportSpecifier(parent) ||
    ast.isExportSpecifier(parent) ||
    ast.isJsxOpeningLikeElement(parent) ||
    ast.isJsxClosingElement(parent)
  ) {
    return false;
  }
  // The name of something, rather than its value. In `{ show }` it's both.
  if ('name' in parent && parent.name === node && !ast.isShorthandPropertyAssignment(parent)) {
    return false;
  }
  if (ast.isBindingElement(parent)) return parent.initializer === node;
  // What's called goes nowhere itself
  if ((ast.isCallExpression(parent) || ast.isNewExpression(parent)) && parent.expression === node) {
    return false;
  }
  if (
    ast.isPropertyAssignment(parent) ||
    ast.isShorthandPropertyAssignment(parent) ||
    ast.isSpreadAssignment(parent)
  ) {
    return ast.isObjectLiteralExpression(parent.parent) && mayPassData(parent.parent);
  }
  if (ast.isArrayLiteralExpression(parent)) return mayPassData(parent);
  if (ast.isArrowFunction(parent)) {
    return parent.body === node && enclosingFunctionMayProvideReturnContext(parent);
  }
  if (ast.isReturnStatement(parent)) {
    const fn = findEnclosingFunction(parent);
    return Boolean(fn && enclosingFunctionMayProvideReturnContext(fn));
  }
  if (ast.isJsxAttribute(parent)) {
    const opening = parent.parent?.parent;
    if (opening && ast.isJsxOpeningLikeElement(opening) && isIntrinsicJsxTag(opening)) {
      return false;
    }
  }
  if (ast.isJsxExpression(parent)) {
    const container = parent.parent;
    if (ast.isJsxFragment(container)) return false;
    if (ast.isJsxElement(container) && isIntrinsicJsxTag(container.openingElement)) {
      return false;
    }
    if (ast.isJsxAttribute(container)) {
      const opening = container.parent?.parent;
      if (opening && ast.isJsxOpeningLikeElement(opening) && isIntrinsicJsxTag(opening)) {
        return false;
      }
    }
  }
  if (ast.isVariableDeclaration(parent)) {
    // An explicit annotation also supplies a contextual type to a destructured initializer.
    return Boolean(parent.type);
  }
  if (ast.isAsExpression(parent) || ast.isSatisfiesExpression(parent)) {
    return false;
  }
  if (ast.isBinaryExpression(parent)) {
    const kind = parent.operatorToken.kind;
    if (kind === ast.SyntaxKind.EqualsToken) return false;
    if (
      kind === ast.SyntaxKind.QuestionQuestionToken ||
      kind === ast.SyntaxKind.BarBarToken ||
      kind === ast.SyntaxKind.AmpersandAmpersandToken
    ) {
      return parent.right === node || mayPassData(parent);
    }
    if (kind === ast.SyntaxKind.CommaToken) return parent.right === node && mayPassData(parent);
    return false;
  }
  if (ast.isConditionalExpression(parent)) {
    return parent.condition !== node;
  }
  if (
    ast.isParenthesizedExpression(parent) ||
    ast.isAwaitExpression(parent) ||
    ast.isNonNullExpression(parent)
  ) {
    return mayPassData(parent);
  }
  return !isDestructured(node);
}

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
    (ast.isBinaryExpression(parent) &&
      (parent.operatorToken.kind === ast.SyntaxKind.QuestionQuestionToken ||
        parent.operatorToken.kind === ast.SyntaxKind.BarBarToken))
  ) {
    ({ parent } = parent);
  }
  return ast.isVariableDeclaration(parent) && !parent.type && !ast.isIdentifier(parent.name);
}
