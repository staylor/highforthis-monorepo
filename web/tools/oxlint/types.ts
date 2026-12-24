import type * as ast from 'typescript/ast';
import type { API, APIRequestGenerator, Checker, NodeHandle, Type } from 'typescript/sync';

// What oxlint leaves out for plugins: the types in the code. A rule gets the whole app here, with
// TypeScript's checker to ask about it, rather than the one file oxlint hands it.
//
// TypeScript is a program of its own, and each question is a message to it and back. So questions
// about nodes take all of a rule's nodes at once, and rules `remember` what they're told of a type.

export interface AppTypes {
  /** The app's folder, with a slash after it */
  folder: string;
  /** The paths of the app's own files */
  fileNames: readonly string[];
  /** Loads the ASTs of the app's files, or just those `include` asks for */
  sourceFiles: (include?: (fileName: string) => boolean) => readonly ast.SourceFile[];
  checker: Checker;
  /** Asks many things at once */
  batch: API['batch'];
  /** Whether the app declares something itself, rather than a library or TypeScript */
  declares: (declaration: NodeHandle) => boolean;
  /** The types of expressions, patterns that take one apart, or types in the code */
  nodeTypes: (nodes: Iterable<ast.Node>) => Map<ast.Node, Type>;
  [Symbol.dispose]: () => void;
}

export type Call = ast.CallExpression | ast.NewExpression | ast.JsxOpeningLikeElement;

export interface LoadTypesOptions {
  /** Where to read a package's types from, where that isn't where its package.json says */
  paths?: Record<string, string[]>;
  /** Root files to leave out of the program, such as tests */
  exclude?: RegExp;
}

/** The types of the app at `root`, which has a tsconfig.json and its code in `app/`. */
export function loadTypes(api: API, root: string, options?: LoadTypesOptions): AppTypes {
  const parsed = api.parseConfigFile(`${root}/tsconfig.json`);
  if (parsed.errors.length > 0) {
    throw new Error(parsed.errors.map(({ text }) => text).join('\n'));
  }
  const exclude = options?.exclude;
  const rootFiles = exclude
    ? parsed.fileNames.filter((name) => !exclude.test(name))
    : parsed.fileNames;
  const compilerOptions = options?.paths
    ? { ...parsed.options, paths: options.paths }
    : parsed.options;
  const program = api.createProgram(rootFiles, compilerOptions);
  const { checker } = program.getProject();
  const folder = `${root}/app/`;
  const fileNames = program.getSourceFileNames().filter((name) => name.startsWith(folder));
  // A declaration has its file's path as TypeScript compares it, in lower case on a Mac
  const canonicalFolder = `${api.getCanonicalFileName(folder).replace(/\/?$/, '/')}`;

  return {
    folder,
    fileNames,
    sourceFiles: (include) =>
      (include ? fileNames.filter(include) : fileNames).flatMap(
        (name) => program.getSourceFile(name) ?? []
      ),
    checker,
    batch: api.batch.bind(api),
    declares: ({ path }) => path.startsWith(canonicalFolder),
    nodeTypes: (nodes) => {
      const asked = Array.isArray(nodes) ? nodes : [...nodes];
      const answers = asked.length > 0 ? checker.getTypeAtLocation(asked) : [];
      const map = new Map<ast.Node, Type>();
      for (let index = 0; index < asked.length; index++) map.set(asked[index], answers[index]);
      return map;
    },
    [Symbol.dispose]: () => program.dispose(),
  };
}

/**
 * A question for TypeScript, or some code that asks them. Everything in one `all`, or in one
 * `batch`, is asked together: its first questions go in one message, then its second ones.
 */
export type Asking<Answer = void> = APIRequestGenerator<Answer>;

/** An answer that's already in hand, without starting a generator for it */
export function answered<Answer>(value: Answer): Asking<Answer> {
  const iterator = {
    next: () => ({ done: true as const, value }),
    return: (returned: Answer) => ({ done: true as const, value: returned }),
    throw: (error: unknown): never => {
      throw error;
    },
    [Symbol.iterator]() {
      return iterator;
    },
    [Symbol.dispose]() {},
  };
  return iterator as unknown as Asking<Answer>;
}

/**
 * Keeps a question's answer for each type, symbol or signature it's asked of. A question that
 * takes more than the one thing says what its `keyOf` is.
 */
export function remember<Asked extends [object, ...unknown[]], Answer>(
  ask: (...asked: Asked) => Asking<Answer>,
  keyOf: (...asked: Asked) => object | number | string = (...[subject]) => subject
) {
  const answers = new Map<object | number | string, Answer>();
  const asking = new Set<object | number | string>();
  function* askOnce(key: object | number | string, asked: Asked): Asking<Answer> {
    if (!asking.has(key)) {
      asking.add(key);
      answers.set(key, yield* ask(...asked));
    }
    // Something else in the batch has asked, so this sits out until the answer is in
    while (!answers.has(key)) yield [];
    return answers.get(key) as Answer;
  }
  return Object.assign(
    (...asked: Asked): Asking<Answer> => {
      const key = keyOf(...asked);
      return answers.has(key) ? answered(answers.get(key) as Answer) : askOnce(key, asked);
    },
    { answers, asking }
  );
}
