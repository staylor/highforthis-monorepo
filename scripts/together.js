import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Runs commands at the same time, as `pnpm lint` does with its checks. One that fails doesn't stop
// the rest, and each one's output is shown whole when it's done.

const commands = process.argv.slice(2);
const folder = process.cwd();
const env = {
  ...process.env,
  // pnpm adds this for a script, and one of these may be run without it
  PATH: [path.join(folder, 'node_modules/.bin'), process.env.PATH].join(path.delimiter),
  // Node keeps each module it loads here as it compiled it, and each TypeScript file with its
  // types taken out, so that a command starts sooner the next time
  NODE_COMPILE_CACHE:
    process.env.NODE_COMPILE_CACHE ?? path.join(folder, 'node_modules/.cache/node-compile-cache'),
  // A command that writes to this script, not the terminal, would leave its colors out
  ...(process.stdout.isTTY && { FORCE_COLOR: '1' }),
};

/** The scripts of the package this runs in */
function scriptsHere() {
  try {
    return JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8')).scripts ?? {};
  } catch {
    return {};
  }
}

const scripts = scriptsHere();

/**
 * A command that asks pnpm for one of the package's scripts is run as that script, with what
 * follows its name added to it. Starting pnpm again takes about half a second, which is as long as
 * some of the checks do.
 */
function withoutPnpm(command) {
  const [, name, rest] = /^pnpm (?:run )?(\S+)(.*)$/s.exec(command) ?? [];
  return Object.hasOwn(scripts, name) ? scripts[name] + rest : command;
}

const NEEDS_SHELL = /[|&;<>()$`\\"'*?\n]/;

function spawnCommand(command) {
  if (NEEDS_SHELL.test(command)) {
    return spawn(command, { shell: true, env, stdio: ['ignore', 'pipe', 'pipe'] });
  }
  const [file, ...args] = command.trim().split(/\s+/);
  return spawn(file, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
}

const run = (command) =>
  new Promise((resolve) => {
    const output = [];
    const child = spawnCommand(command);
    child.stdout.on('data', (chunk) => output.push(chunk));
    child.stderr.on('data', (chunk) => output.push(chunk));
    child.on('close', (code) => {
      process.stdout.write(Buffer.concat([Buffer.from(`$ ${command}\n`), ...output]));
      resolve(code);
    });
  });

const codes = await Promise.all(commands.map(withoutPnpm).map(run));
process.exitCode = codes.every((code) => code === 0) ? 0 : 1;
