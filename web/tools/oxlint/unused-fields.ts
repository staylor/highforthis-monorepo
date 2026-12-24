import type { FieldNode, SelectionNode, SelectionSetNode } from 'graphql';
import * as ast from 'typescript/ast';
import {
  all,
  ObjectFlags,
  SignatureKind,
  SymbolFlags,
  TypeFlags,
  type Checker,
  type NodeHandle,
  type Signature,
  type Symbol as Property,
  type Type,
  type TypeReference,
} from 'typescript/sync';

import { documentsIn, fieldsIn, responseName, type Document } from './documents.ts';
import { remember, type AppTypes, type Asking, type Call } from './types.ts';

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
/** The kinds of type that say what all of their properties are, where they're declared */
const DECLARED_WHOLE = SymbolFlags.Interface | SymbolFlags.Class;

/** The unused fields of an app, whose generated types are in its `types/graphql.ts` */
export function findUnusedFields(app: AppTypes): UnusedFields {
  const files = app.files.filter(({ fileName }) => !/\.(test|fixtures)\./.test(fileName));
  const generated = files.find(({ fileName }) => fileName === `${app.folder}types/graphql.ts`);
  if (!generated) {
    throw new Error(`${app.folder}types/graphql.ts is missing. Run pnpm codegen.`);
  }
  const code = files.filter(({ fileName }) => !fileName.startsWith(`${app.folder}types/`));
  const documents = documentsInCode(code);
  const used = usedDeclarations(app, placesIn(code));
  return unusedIn(app, documents, generated, used);
}

const members = function* (type: Type): Asking<readonly Type[]> {
  return type.isUnionType() ? yield* type.getTypes.gen() : [type];
};

/** A declaration's own name, since TypeScript answers with a new object for it each time */
const idOf = ({ sourceFileId, index }: NodeHandle) => `${sourceFileId} ${index}`;

/** The places in the code that may read a field, or pass data on */
interface Places {
  /** A name read from a value: `show.title`, `{ title } = show` or `'title' in show` */
  reads: { from: ast.Node; name: string }[];
  /** `row[key]` */
  elements: ast.ElementAccessExpression[];
  /** A value that's given to something of another type: `a = b` or `b as A` */
  passed: { from: ast.Expression; to: ast.Node }[];
  calls: Call[];
  /** Values that may be expected to be of a type: an argument, a prop, an answer, a variable */
  values: ast.Expression[];
}

/** Finds them from the code alone, so that TypeScript can be asked about them all at once */
function placesIn(code: readonly ast.SourceFile[]): Places {
  const places: Places = { reads: [], elements: [], passed: [], calls: [], values: [] };
  const addRead = (from: ast.Node, name: string) => places.reads.push({ from, name });

  const visit = (node: ast.Node) => {
    if (ast.isTypeNode(node)) return;
    if (ast.isPropertyAccessExpression(node)) {
      addRead(node.expression, node.name.text);
    } else if (ast.isElementAccessExpression(node)) {
      places.elements.push(node);
    } else if (ast.isBindingElement(node) && ast.isObjectBindingPattern(node.parent)) {
      const name = node.propertyName ?? node.name;
      if (!node.dotDotDotToken && name && (ast.isIdentifier(name) || ast.isStringLiteral(name))) {
        addRead(node.parent, name.text);
      }
    } else if (ast.isBinaryExpression(node)) {
      const { left, operatorToken, right } = node;
      if (operatorToken.kind === ast.SyntaxKind.InKeyword && ast.isStringLiteral(left)) {
        addRead(right, left.text);
      } else if (operatorToken.kind === ast.SyntaxKind.EqualsToken) {
        places.passed.push({ from: right, to: left });
      }
    } else if (ast.isAsExpression(node) || ast.isSatisfiesExpression(node)) {
      if (!ast.isConstTypeReference(node.type)) {
        places.passed.push({ from: node.expression, to: node.type });
      }
    } else if (
      ast.isCallExpression(node) ||
      ast.isNewExpression(node) ||
      ast.isJsxOpeningLikeElement(node)
    ) {
      places.calls.push(node);
    }
    if (ast.isExpression(node) && mayPassData(node)) places.values.push(node);
    node.forEachChild(visit);
  };
  code.forEach(visit);
  return places;
}

/** Every property declaration in the app that code reads, or whose value ends up in one that is */
function usedDeclarations(
  { checker, declares, ...app }: AppTypes,
  { reads, elements, passed, calls, values }: Places
) {
  const types = app.nodeTypes(
    new Set([
      ...reads.map(({ from }) => from),
      ...elements.flatMap((node) => [node.expression, node.argumentExpression]),
      ...passed.flatMap(({ from, to }) => [from, to]),
      ...values,
    ])
  );
  const typeAt = (node: ast.Node) => types.get(node) as Type;

  const used = new Set<string>();
  /** For each declaration, those whose values are passed on to it */
  const sources = new Map<string, Set<string>>();
  const allRead = new Set<number>();
  const followed = new Set<string>();

  const typeOf = remember((property: Property) => checker.getTypeOfSymbol.gen(property));
  /** The types whose every property is known */
  const listed = new Map<number, Map<string, Property>>();
  /** Every property of a type. A library's type can have hundreds, so this is for the app's. */
  const properties = remember(function* (type: Type) {
    const found = yield* checker.getPropertiesOfType.gen(type);
    const named = new Map(found.map((property) => [property.name, property]));
    listed.set(type.id, named);
    return named;
  });
  /** One property of a type, without asking for the rest of them */
  const propertyOf = remember(
    function* (type: Type, name: string) {
      const named = listed.get(type.id);
      return named ? named.get(name) : yield* checker.getPropertyOfType.gen(type, name);
    },
    (type, name) => `${type.id} ${name}`
  );
  const membersOf = remember(members);
  const stringIndex = remember((type: Type) => type.getStringIndexType.gen());
  const numberIndex = remember((type: Type) => type.getNumberIndexType.gen());
  const callSignatures = remember((type: Type) =>
    checker.getSignaturesOfType.gen(type, SignatureKind.Call)
  );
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
  /** What an array or a tuple holds */
  const itemTypes = remember(function* (type: Type) {
    return isReference(type) &&
      ((yield* checker.isArrayType.gen(type)) || (yield* checker.isTupleType.gen(type)))
      ? yield* typeArguments(type)
      : undefined;
  });

  /** The properties of a type that the app declares. A library's own interface or class has none. */
  const appProperties = remember(function* (type: Type) {
    const symbol = yield* symbolOf(type);
    if (symbol && symbol.flags & DECLARED_WHOLE && !symbol.declarations.some(declares)) return [];
    const named = yield* properties(type);
    return [...named.values()].filter((property) => property.declarations.some(declares));
  });

  const read = (property?: Property) => {
    for (const declaration of property?.declarations ?? []) {
      used.add(idOf(declaration));
    }
  };

  /** The members of the type that a value's properties are read from, such as `String` for a string */
  const apparent = remember(function* (type: Type) {
    return yield* members(yield* checker.getApparentType.gen(type));
  });

  const readNamed = function* (type: Type, name: string): Asking {
    const from = yield* apparent(type);
    (yield* all(...from.map((member) => propertyOf(member, name)))).forEach(read);
  };

  /** A type's members, with a promise's result in place of the promise */
  const settled = remember(function* (type: Type): Asking<Type[]> {
    const settling = (yield* membersOf(type)).map(function* (member): Asking<Type[]> {
      if (!isReference(member) || !/^Promise(Like)?$/.test(yield* nameOf(member))) return [member];
      const [result] = yield* typeArguments(member);
      return result ? yield* settled(result) : [member];
    });
    return (yield* all(...settling)).flat();
  });

  /** Counts everything in a type as read, for data that goes where it can't be followed */
  const readAll = function* (type: Type): Asking {
    const unread = (yield* settled(type)).filter(
      ({ id, flags }) => flags & OBJECT && !allRead.has(id)
    );
    unread.forEach(({ id }) => allRead.add(id));
    yield* all(
      ...unread.map(function* (member): Asking {
        const items = yield* itemTypes(member);
        if (items) {
          yield* all(...items.map(readAll));
          return;
        }
        const inside = yield* appProperties(member);
        inside.forEach(read);
        yield* all(
          ...inside.map(function* (property): Asking {
            yield* readAll(yield* typeOf(property));
          })
        );
      })
    );
  };

  /** Follows data of one type to where it's used as another */
  const follow = function* (from: Type, to: Type, depth = 0): Asking {
    if (from.id === to.id || depth > MAX_DEPTH) return;
    if (from.flags & (TypeFlags.Any | TypeFlags.Never) || to.flags & TypeFlags.Never) return;
    if (!(from.flags & MAY_HOLD_DATA)) return;
    const key = `${from.id} ${to.id} ${depth === 0}`;
    if (followed.has(key)) return;
    followed.add(key);
    // A component's handle goes to helpers that take any component's, and don't read its props
    if ((yield* nameOf(from)) === 'Handle') return;

    const [source, target] = yield* all(settled(from), settled(to));
    yield* all(
      ...source
        .filter(({ flags }) => flags & (OBJECT | TypeFlags.TypeParameter))
        .flatMap((member) =>
          target
            .filter(({ id }) => id !== member.id)
            .map((into) => followMember(member, into, depth))
        )
    );
  };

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

    const [sourceItems, targetItems] = yield* all(itemTypes(source), itemTypes(target));
    if (sourceItems) {
      const numbered = targetItems ? undefined : yield* numberIndex(target);
      const into = targetItems ?? (numbered ? [numbered] : yield* typeArguments(target));
      yield* all(
        ...sourceItems.flatMap((item, index) => {
          const slot = into[index] ?? into[0];
          return slot ? [follow(item, slot, depth + 1)] : [];
        })
      );
      return;
    }
    if (targetItems) return;

    // Two of the same generic type, such as Map
    const sourceArguments = yield* typeArguments(source);
    if (sourceArguments.length > 0 && (yield* targetOf(source)) === (yield* targetOf(target))) {
      const into = yield* typeArguments(target);
      yield* all(
        ...sourceArguments.map((argument, index) => follow(argument, into[index], depth + 1))
      );
      return;
    }

    // A function passed as a callback is given the callback's arguments, and answers its caller
    const [[callback], [caller]] = yield* all(callSignatures(source), callSignatures(target));
    if (callback && caller) {
      yield* followCallback(callback, caller, depth);
    } else {
      yield* followProperties(source, target, depth, Boolean(caller));
    }
  };

  const followCallback = function* (callback: Signature, caller: Signature, depth: number): Asking {
    const [given, taken] = yield* all(caller.getParameters.gen(), callback.getParameters.gen());
    const parameters = taken.slice(0, given.length).map(function* (parameter, index): Asking {
      const [from, to] = yield* all(typeOf(given[index]), typeOf(parameter));
      yield* follow(from, to, depth + 1);
    });
    const followAnswer = function* (): Asking {
      const answer = yield* caller.getReturnType.gen();
      if (!(answer.flags & (UNTYPED | TypeFlags.Void))) {
        yield* follow(yield* callback.getReturnType.gen(), answer, depth + 1);
      }
    };
    yield* all(...parameters, followAnswer());
  };

  const followProperties = function* (
    source: Type,
    target: Type,
    depth: number,
    isFunction: boolean
  ): Asking {
    const passed = yield* appProperties(source);
    if (passed.length === 0) return;
    const indexed = yield* stringIndex(target);
    // Asked for by name, a function answers with every function's `name` and `length` too
    const listing = isFunction ? yield* properties(target) : undefined;
    const taking = listing
      ? passed.map(({ name }) => listing.get(name))
      : yield* all(...passed.map(({ name }) => propertyOf(target, name)));
    if (!indexed && !taking.some(Boolean)) {
      // `{}` takes anything and says nothing of what's read
      if (depth === 0 && !isFunction && (yield* properties(target)).size === 0) {
        yield* readAll(source);
      }
      return;
    }
    yield* all(
      ...passed.map(function* (property, index): Asking {
        const into = taking[index];
        if (into) {
          if (into.id === property.id) return;
          passOn(property, into);
          const [from, to] = yield* all(typeOf(property), typeOf(into));
          yield* follow(from, to, depth + 1);
        } else if (indexed) {
          read(property);
          yield* follow(yield* typeOf(property), indexed, depth + 1);
        }
      })
    );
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
  const readElement = function* (node: ast.ElementAccessExpression): Asking {
    const type = typeAt(node.expression);
    const key = typeAt(node.argumentExpression);
    if (key.flags & TypeFlags.NumberLike) return;
    if (yield* itemTypes(yield* checker.getNonNullableType.gen(type))) return;
    const names = (yield* members(key)).map((name) =>
      name.isStringLiteralType() ? name.value : undefined
    );
    if (names.includes(undefined)) {
      yield* readAll(type);
    } else {
      yield* all(...names.flatMap((name) => (name === undefined ? [] : [readNamed(type, name)])));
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
      ...parameters.map(function* ({ constraint }, index): Asking {
        if (constraint && given[index]) {
          yield* follow(given[index], yield* checker.getTypeAtLocation.gen(constraint));
        }
      })
    );

    const values = ast.isJsxOpeningLikeElement(node) ? [] : (node.arguments ?? []);
    for (const [index, parameter] of declaration.parameters.entries()) {
      const type = 'type' in parameter ? parameter.type : undefined;
      const value = values[index];
      const keyed = type && value && ast.isStringLiteralLikeNode(value) && keyOf(type);
      const of =
        given[parameters.findIndex((typed) => 'name' in typed && typed.name.text === keyed)];
      if (keyed && of) yield* readNamed(of, value.text);
    }
  };

  const called = app.signatures(calls);
  /** Whether a value that's written out where it's passed has data in it. Text and numbers aren't. */
  const holdsData = (node: ast.Node): boolean => {
    if (ast.isParenthesizedExpression(node)) return holdsData(node.expression);
    if (ast.isObjectLiteralExpression(node)) {
      return node.properties.some(
        (property) => !ast.isPropertyAssignment(property) || holdsData(property.initializer)
      );
    }
    if (ast.isArrayLiteralExpression(node)) return node.elements.some(holdsData);
    if (ast.isLiteralExpression(node) || ast.isTemplateExpression(node)) return false;
    if (isUntypedFunction(node)) return false;
    const type = types.get(node);
    return !type || Boolean(type.flags & MAY_HOLD_DATA);
  };
  const data = values.filter((node) => typeAt(node).flags & MAY_HOLD_DATA && holdsData(node));
  const expected = app.contextualTypes(data);
  app.batch([
    ...reads.map(({ from, name }) => readNamed(typeAt(from), name)),
    ...elements.map(readElement),
    ...passed.map(({ from, to }) => follow(typeAt(from), typeAt(to))),
    ...calls.map((node) => followTypeArguments(node, called.get(node))),
    ...data.flatMap((node) => {
      const type = expected.get(node);
      return type ? [follow(typeAt(node), type)] : [];
    }),
  ]);

  // A Set goes on to what's added to it while it's being gone through
  for (const declaration of used) {
    sources.get(declaration)?.forEach((source) => used.add(source));
  }
  return used;
}

const isReference = (type: Type): type is TypeReference =>
  type.isObjectType() && Boolean(type.objectFlags & ObjectFlags.Reference);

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
  return ast.isTypeOperatorNode(node) && node.operator === ast.SyntaxKind.KeyOfKeyword
    ? node.type.getText()
    : node.forEachChild(keyOf);
}

/** Whether an expression's value may be data that lands somewhere, going by the code alone */
function mayPassData(node: ast.Expression) {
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
  // The name of something, rather than its value. In `{ show }` it's both.
  if ('name' in parent && parent.name === node && !ast.isShorthandPropertyAssignment(parent)) {
    return false;
  }
  if (
    ast.isBindingElement(parent) ||
    ast.isImportSpecifier(parent) ||
    ast.isExportSpecifier(parent) ||
    ast.isJsxOpeningLikeElement(parent) ||
    ast.isJsxClosingElement(parent)
  ) {
    return ast.isBindingElement(parent) && parent.initializer === node;
  }
  // What's read from or called, which goes nowhere itself
  if (
    (ast.isPropertyAccessExpression(parent) ||
      ast.isElementAccessExpression(parent) ||
      ast.isCallExpression(parent)) &&
    parent.expression === node
  ) {
    return false;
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
  { checker, batch }: AppTypes,
  documents: ReturnType<typeof documentsInCode>,
  generated: ast.SourceFile,
  used: ReadonlySet<string>
): UnusedFields {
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
  const match = function* ({ selections }: SelectionSetNode, parents: readonly Type[]): Asking {
    yield* all(...selections.map((selection) => matchSelection(selection, parents)));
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
    const from = (yield* all(...parents.map(members))).flat();
    const found = yield* all(...from.map((parent) => checker.getPropertyOfType.gen(parent, name)));
    const properties = found.flatMap((property) => property ?? []);
    if (properties.some(isUsed)) usedFields.add(selection);
    if (selection.selectionSet) {
      const records = yield* all(
        ...properties.map(function* (property) {
          return yield* recordType(checker, yield* checker.getTypeOfSymbol.gen(property));
        })
      );
      yield* match(selection.selectionSet, records);
    }
  };

  batch(
    documents.map(function* ({ file, document }): Asking {
      const name = `${document.name}${document.type}`;
      const type = types.get(plain(name));
      if (!type) {
        throw new Error(`${file}: ${name} has no generated type. Run pnpm codegen.`);
      }
      yield* match(document.selectionSet, [yield* checker.getDeclaredTypeOfSymbol.gen(type)]);
    })
  );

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
function* recordType(checker: Checker, type: Type): Asking<Type> {
  const record = yield* checker.getNonNullableType.gen(type);
  return isReference(record) && (yield* checker.isArrayType.gen(record))
    ? yield* recordType(checker, (yield* checker.getTypeArguments.gen(record))[0])
    : record;
}
