import type * as ast from 'typescript/ast';
import type {
  API,
  APIRequestGenerator,
  Checker,
  NodeHandle,
  Program,
  Signature,
  Type,
} from 'typescript/sync';

// What oxlint leaves out for plugins: the types in the code. A rule gets the whole app here, with
// TypeScript's checker to ask about it, rather than the one file oxlint hands it.
//
// TypeScript is a program of its own, and each question is a message to it and back. So questions
// about nodes take all of a rule's nodes at once, and rules `remember` what they're told of a type.

export interface AppTypes {
  /** The app's folder, with a slash after it */
  folder: string;
  /** The app's own files */
  files: readonly ast.SourceFile[];
  checker: Checker;
  /** Asks many things at once */
  batch: (asking: readonly Asking[]) => void;
  /** Whether the app declares something itself, rather than a library or TypeScript */
  declares: (declaration: NodeHandle) => boolean;
  /** The types of expressions, patterns that take one apart, or types in the code */
  nodeTypes: (nodes: Iterable<ast.Node>) => Map<ast.Node, Type>;
  /** The types that expressions are expected to be of, where they are */
  contextualTypes: (nodes: Iterable<ast.Expression>) => Map<ast.Node, Type | undefined>;
  /** What calls call */
  signatures: (nodes: Iterable<Call>) => Map<ast.Node, Signature | undefined>;
}

export type Call = ast.CallExpression | ast.NewExpression | ast.JsxOpeningLikeElement;

/**
 * The types of the app at `root`, which has a tsconfig.json and its code in `app/`. `paths` says
 * where to read a package's types from, where that isn't where its package.json says.
 */
export function loadTypes(api: API, root: string, paths?: Record<string, string[]>): AppTypes {
  const { fileNames, options, errors } = api.parseConfigFile(`${root}/tsconfig.json`);
  if (errors.length > 0) {
    throw new Error(errors.map(({ text }) => text).join('\n'));
  }
  const program = api.createProgram(fileNames, paths ? { ...options, paths } : options);
  const { checker } = program.getProject();
  const folder = `${root}/app/`;
  const files = filesIn(program, folder);
  // A declaration has its file's path as TypeScript compares it, in lower case on a Mac
  const appPaths = new Set<string>(files.map(({ path }) => path));

  return {
    folder,
    files,
    checker,
    batch: (asking) => void api.batch(...asking),
    declares: ({ path }) => appPaths.has(path),
    nodeTypes: askAll((nodes) => checker.getTypeAtLocation(nodes)),
    contextualTypes: askAll((nodes) =>
      api.batch(...nodes.map((node) => checker.getContextualType.gen(node)))
    ),
    signatures: askAll((nodes) =>
      api.batch(...nodes.map((node) => checker.getResolvedSignature.gen(node)))
    ),
  };
}

const filesIn = (program: Program, folder: string) =>
  program
    .getSourceFileNames()
    .filter((name) => name.startsWith(folder))
    .flatMap((name) => program.getSourceFile(name) ?? []);

/** Asks a question of many nodes in one message */
const askAll =
  <TNode extends ast.Node, Answer>(ask: (nodes: TNode[]) => readonly Answer[]) =>
  (nodes: Iterable<TNode>) => {
    const asked = [...nodes];
    const answers = asked.length > 0 ? ask(asked) : [];
    return new Map<ast.Node, Answer>(asked.map((node, index) => [node, answers[index]]));
  };

/**
 * A question for TypeScript, or some code that asks them. Everything in one `all`, or in one
 * `batch`, is asked together: its first questions go in one message, then its second ones.
 */
export type Asking<Answer = void> = APIRequestGenerator<Answer>;

/**
 * Keeps a question's answer for each type or property it's asked of. A question that takes more
 * than the one thing says what its `keyOf` is.
 */
export function remember<Asked extends [{ id: number }, ...unknown[]], Answer>(
  ask: (...asked: Asked) => Asking<Answer>,
  keyOf: (...asked: Asked) => number | string = (...[subject]) => subject.id
) {
  const answers = new Map<number | string, Answer>();
  const asking = new Set<number | string>();
  return function* (...asked: Asked): Asking<Answer> {
    const key = keyOf(...asked);
    if (!asking.has(key)) {
      asking.add(key);
      answers.set(key, yield* ask(...asked));
    }
    // Something else in the batch has asked, so this sits out until the answer is in
    while (!answers.has(key)) yield [];
    return answers.get(key) as Answer;
  };
}
