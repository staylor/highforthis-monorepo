/**
 * Does work a few pieces at a time, in the order it's asked for: the rest waits its turn. It's for
 * work that anyone can ask the server for a lot of at once and that takes memory while it's done,
 * such as drawing a map.
 */
export function turns(atOnce: number) {
  let taken = 0;
  const waiting: (() => void)[] = [];
  return {
    /** Whether work asked for now would start now. */
    get free() {
      return taken < atOnce;
    },
    async take<T>(work: () => Promise<T>): Promise<T> {
      if (taken < atOnce) {
        taken++;
      } else {
        // The work before this hands its turn on, so the count stays as it is
        await new Promise<void>((resolve) => waiting.push(resolve));
      }
      try {
        return await work();
      } finally {
        const next = waiting.shift();
        if (next) {
          next();
        } else {
          taken--;
        }
      }
    },
  };
}
