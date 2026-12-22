import { fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import type { Makers } from './picture-process.ts';

const IDLE_MS = 60_000;
const FONTCONFIG_FILE = fileURLToPath(new URL('../actions/og-fonts/fonts.conf', import.meta.url));
const waiting = new Map<number, PromiseWithResolvers<Uint8Array>>();
let lastId = 0;
let running: ChildProcess | undefined;
let idle: NodeJS.Timeout | undefined;

function stop(child: ChildProcess) {
  if (running !== child) return;
  running = undefined;
  clearTimeout(idle);
  if (child.connected) child.disconnect();
  for (const { reject } of waiting.values()) {
    reject(new Error('The process that makes the pictures ended'));
  }
  waiting.clear();
}

function idleWhenFree(child: ChildProcess) {
  if (waiting.size > 0 || running !== child) return;
  // An idle process doesn't keep this one running
  child.unref();
  child.channel?.unref();
  clearTimeout(idle);
  idle = setTimeout(() => stop(child), IDLE_MS).unref();
}

function start() {
  const child = fork(new URL('./picture-process.ts', import.meta.url), {
    execArgv: ['--import', 'remix/node-tsx'],
    // Set before sharp loads in the worker; see picture-process.ts
    env: { ...process.env, FONTCONFIG_FILE, PANGOCAIRO_BACKEND: 'fontconfig' },
    serialization: 'advanced',
  });
  const lost = () => stop(child);
  child.on('error', lost).on('disconnect', lost).on('exit', lost);
  child.on('message', ({ id, bytes, error }: PictureReply) => {
    const reply = waiting.get(id);
    if (!reply) return;
    waiting.delete(id);
    // A copy, because the bytes are a view of everything that was read with them
    if (bytes) reply.resolve(new Uint8Array(bytes));
    else reply.reject(error);
    idleWhenFree(child);
  });
  return child;
}

interface PictureReply {
  id: number;
  bytes?: Uint8Array;
  error?: unknown;
}

/**
 * Makes a picture with sharp, in a process of its own that ends once it has been idle for a while.
 * sharp and the maps' renderer don't give back the memory they took for as long as their process
 * runs, and the server would stay hundreds of megabytes larger. When the process breaks down, what
 * it was making rejects, and the next picture starts another.
 */
export async function makePicture<Name extends keyof Makers>(
  name: Name,
  ...parts: Parameters<Makers[Name]>
): Promise<Uint8Array> {
  if (process.env.NODE_ENV === 'test') {
    // Where the tests' stand-in for `fetch` is
    const { make } = await import('./picture-process.ts');
    return make(name, parts);
  }
  // The channel can already be closed before 'disconnect' or 'exit' arrives. Settle the old
  // requests before giving the next process the queue.
  if (running && !running.connected) stop(running);
  running ??= start();
  clearTimeout(idle);
  const child = running;
  child.ref();
  child.channel?.ref();
  const id = ++lastId;
  try {
    // This throws when a part can't be cloned or the channel closed, and then there's no reply
    child.send({ id, name, parts });
  } catch (error) {
    idleWhenFree(child);
    throw error;
  }
  const reply = Promise.withResolvers<Uint8Array>();
  waiting.set(id, reply);
  return reply.promise;
}
