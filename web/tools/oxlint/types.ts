import * as ast from 'typescript/ast';
import type { API, Checker, NodeHandle, Program, Signature, Type } from 'typescript/sync';

// What oxlint leaves out for plugins: the types in the code. A rule gets the whole app here, with
// TypeScript's checker to ask about it, rather than the one file oxlint hands it.
//
// TypeScript is a program of its own, and each question is a message to it and back. So this asks
// about all of a file's nodes at once, the first time a rule asks about one of them, and rules
// `remember` what they're told of a type.

export interface AppTypes {
  /** The app's folder, with a slash after it */
  folder: string;
  /** The app's own files */
  files: readonly ast.SourceFile[];
  checker: Checker;
  /** Whether the app declares something itself, rather than a library or TypeScript */
  declares: (declaration: NodeHandle) => boolean;
  /** The type of an expression, a pattern that takes one apart, or a type in the code */
  nodeTypes: (node: ast.Node) => Type;
  /** The type an expression is expected to be of, where it is */
  contextualTypes: (node: ast.Expression) => Type | undefined;
  /** What a call calls */
  signatures: (node: Call) => Signature | undefined;
}

type Call = ast.CallExpression | ast.NewExpression | ast.JsxOpeningLikeElement;

const isCall = (node: ast.Node): node is Call =>
  ast.isCallExpression(node) || ast.isNewExpression(node) || ast.isJsxOpeningLikeElement(node);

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
    declares: ({ path }) => paths.has(path),
    nodeTypes: askByFile(hasType, (nodes) => checker.getTypeAtLocation(nodes)),
    contextualTypes: askByFile(ast.isExpression, (nodes) =>
      api.batch(...nodes.map((node) => checker.getContextualType.gen(node)))
    ),
    signatures: askByFile(isCall, (nodes) =>
      api.batch(...nodes.map((node) => checker.getResolvedSignature.gen(node)))
    ),
  };
}

const filesIn = (program: Program, folder: string) =>
  program
    .getSourceFileNames()
    .filter((name) => name.startsWith(folder))
    .flatMap((name) => program.getSourceFile(name) ?? []);

const hasType = (node: ast.Node): node is ast.Node =>
  ast.isExpression(node) || ast.isObjectBindingPattern(node) || ast.isTypeNode(node);

/** Asks a question of every node of a kind in a file, the first time it's asked of one of them */
function askByFile<TNode extends ast.Node, Answer>(
  isAsked: (node: ast.Node) => node is TNode,
  ask: (nodes: TNode[]) => readonly Answer[]
) {
  const answers = new Map<ast.SourceFile, Map<ast.Node, Answer>>();
  return (node: TNode): Answer => {
    const file = node.getSourceFile();
    let known = answers.get(file);
    if (!known) {
      const nodes: TNode[] = [];
      const visit = (child: ast.Node) => {
        if (isAsked(child)) nodes.push(child);
        child.forEachChild(visit);
      };
      file.forEachChild(visit);
      const told = ask(nodes);
      known = new Map(nodes.map((asked, index) => [asked, told[index]]));
      answers.set(file, known);
    }
    if (!known.has(node)) known.set(node, ask([node])[0]);
    return known.get(node) as Answer;
  };
}

/** Keeps a question's answer for each type or property it's asked of */
export function remember<Subject extends { id: number }, Answer>(
  ask: (subject: Subject) => Answer
) {
  const answers = new Map<number, Answer>();
  return (subject: Subject): Answer => {
    if (!answers.has(subject.id)) answers.set(subject.id, ask(subject));
    return answers.get(subject.id) as Answer;
  };
}
