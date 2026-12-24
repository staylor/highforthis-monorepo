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

/** The types of the app at `root`, which has a tsconfig.json and its code in `app/` */
export function loadTypes(api: API, root: string): AppTypes {
  const { fileNames, options, errors } = api.parseConfigFile(`${root}/tsconfig.json`);
  if (errors.length > 0) {
    throw new Error(errors.map(({ text }) => text).join('\n'));
  }
  const program = api.createProgram(fileNames, options);
  const { checker } = program.getProject();
  const folder = `${root}/app/`;
  const files = filesIn(program, folder);
  // A declaration has its file's path as TypeScript compares it, in lower case on a Mac
  const paths = new Set<string>(files.map(({ path }) => path));

  return {
    folder,
    files,
    checker,
    batch: (asking) => void api.batch(...asking),
    declares: ({ path }) => paths.has(path),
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

/** Keeps a question's answer for each type or property it's asked of */
export function remember<Subject extends { id: number }, Answer>(
  ask: (subject: Subject) => Asking<Answer>
) {
  const answers = new Map<number, Answer>();
  const asked = new Set<number>();
  return function* (subject: Subject): Asking<Answer> {
    const { id } = subject;
    if (!asked.has(id)) {
      asked.add(id);
      answers.set(id, yield* ask(subject));
    }
    // Something else in the batch has asked, so this sits out until the answer is in
    while (!answers.has(id)) yield [];
    return answers.get(id) as Answer;
  };
}
