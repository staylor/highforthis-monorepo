/** Thrown for work that didn't get its turn in the time it could wait. */
export class WaitedTooLong extends Error {}

/**
 * Does work a few pieces at a time, in the order it's asked for: the rest waits its turn. It's for
 * work that anyone can ask the server for a lot of at once and that takes memory while it's done,
 * such as loading a picture to send on.
 */
export function turns(atOnce: number) {
  let taken = 0;
  const waiting = new Set<() => void>();
  return {
    /** Whether work asked for now would start now. */
    get free() {
      return taken < atOnce;
    },
    /** Does the work in its turn, unless it's still waiting for one after `maxWait` milliseconds. */
    async take<T>(work: () => Promise<T>, maxWait: number): Promise<T> {
      if (taken < atOnce) {
        taken++;
      } else {
        // The work before this hands its turn on, so the count stays as it is
        const { promise: turn, resolve: start, reject: giveUp } = Promise.withResolvers<void>();
        waiting.add(start);
        const timer = setTimeout(() => {
          waiting.delete(start);
          giveUp(new WaitedTooLong());
        }, maxWait);
        await turn;
        clearTimeout(timer);
      }
      try {
        return await work();
      } finally {
        const [next] = waiting;
        if (next) {
          waiting.delete(next);
          next();
        } else {
          taken--;
        }
      }
    },
  };
}
