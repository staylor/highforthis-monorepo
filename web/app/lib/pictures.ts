import { fork, type ChildProcess } from 'node:child_process';

import type { Makers } from './picture-process.ts';

const IDLE_MS = 60_000;
const waiting = new Map<number, PromiseWithResolvers<Uint8Array>>();
let lastId = 0;
let running: ChildProcess | undefined;
let idle: NodeJS.Timeout | undefined;

function start() {
  const child = fork(new URL('./picture-process.ts', import.meta.url), {
    execArgv: ['--import', 'remix/node-tsx'],
    serialization: 'advanced',
  });
  const lost = () => {
    if (running !== child) return;
    running = undefined;
    for (const { reject } of waiting.values()) {
      reject(new Error('The process that makes the pictures ended'));
    }
    waiting.clear();
  };
  child.on('error', lost).on('exit', lost);
  child.on('message', ({ id, bytes, error }: PictureReply) => {
    const reply = waiting.get(id);
    if (!reply) return;
    waiting.delete(id);
    // A copy, because the bytes are a view of everything that was read with them
    if (bytes) reply.resolve(new Uint8Array(bytes));
    else reply.reject(error);
    if (waiting.size > 0) return;
    // An idle process doesn't keep this one running
    child.unref();
    child.channel?.unref();
    idle = setTimeout(() => {
      running = undefined;
      child.disconnect();
    }, IDLE_MS).unref();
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
  clearTimeout(idle);
  running ??= start();
  running.ref();
  running.channel?.ref();
  // This throws when no process could be started, and then there's no reply to wait for
  running.send({ id: ++lastId, name, parts });
  const reply = Promise.withResolvers<Uint8Array>();
  waiting.set(lastId, reply);
  return reply.promise;
}
