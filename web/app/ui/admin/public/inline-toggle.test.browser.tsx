// A list row's box that saves as it changes. It runs in a browser (`pnpm test:browser`), since a
// box's checked state is the browser's, with its saves answered here. Client navigation keeps the
// box while the list has the same rows, and gives it the row again, as rendering the root again
// does here. A list with other rows is a new table, with new boxes.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { InlineToggle } from './inline-toggle.tsx';

interface Row {
  id: string;
  checked: boolean;
}

const toggle = ({ id, checked }: Row) => (
  <InlineToggle name="attended" id={id} checked={checked} label={`Attended: ${id}`} />
);

function renderToggle(t: TestContext, row: Row) {
  const saves: Record<string, string>[] = [];
  let failing = false;
  let pending: PromiseWithResolvers<Response> | null = null;
  const realFetch = globalThis.fetch;
  const realError = console.error;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    saves.push(Object.fromEntries(init?.body as URLSearchParams));
    if (pending) {
      const held = pending;
      pending = null;
      return held.promise;
    }
    return new Response(null, { status: failing ? 500 : 204 });
  }) as typeof fetch;
  // A save that fails is logged, which a test that makes one fail doesn't need to read
  console.error = () => {};
  const view = render(toggle(row));
  t.after(() => {
    globalThis.fetch = realFetch;
    console.error = realError;
    view.cleanup();
  });
  const box = () => view.$('input[type="checkbox"]') as HTMLInputElement;
  return {
    box,
    saves,
    /** Makes the saves from here on fail. */
    fail() {
      failing = true;
    },
    /** Holds the next save until the caller fails it. */
    holdNext() {
      const held = Promise.withResolvers<Response>();
      pending = held;
      return {
        async fail() {
          held.resolve(new Response(null, { status: 500 }));
          await view.act(() => new Promise((resolve) => setTimeout(resolve)));
        },
      };
    },
    /** A click, as a person makes it, without waiting for the save to settle. */
    startClick: () => view.act(() => box().click()),
    /** A click, as a person makes it, and the save it starts, through to its answer. */
    async click() {
      const asked = saves.length;
      await view.act(() => box().click());
      for (let tries = 0; tries < 50 && (saves.length === asked || box().disabled); tries += 1) {
        await view.act(() => new Promise((resolve) => setTimeout(resolve, 10)));
      }
    },
    /** The list again, with the row as it is now. */
    navigate: (next: Row) => view.act(() => view.root.render(toggle(next))),
  };
}

describe('InlineToggle', () => {
  it('saves its row as soon as it changes, and shows what it saved', async (t) => {
    const { box, saves, click } = renderToggle(t, { id: 'a', checked: false });
    assert.equal(box().checked, false);

    await click();
    assert.deepEqual(saves, [{ intent: 'attended', id: 'a', attended: 'true' }]);
    assert.equal(box().checked, true);
    assert.equal(box().disabled, false);

    await click();
    assert.deepEqual(saves[1], { intent: 'attended', id: 'a', attended: 'false' });
    assert.equal(box().checked, false);
  });

  it('goes back to what was saved when a save fails', async (t) => {
    const { box, fail, click } = renderToggle(t, { id: 'a', checked: false });
    await click();
    assert.equal(box().checked, true);

    fail();
    await click();
    assert.equal(box().checked, true);
    assert.equal(box().disabled, false);
  });

  it("shows the row's value as the list last brought it", async (t) => {
    const { box, click, navigate } = renderToggle(t, { id: 'a', checked: false });
    await click();

    // The list again, with what was saved
    await navigate({ id: 'a', checked: true });
    assert.equal(box().checked, true);

    // And again, after the row was changed somewhere else
    await navigate({ id: 'a', checked: false });
    assert.equal(box().checked, false);
  });

  it("replaces a saved toggle when the list brings the row's original value again", async (t) => {
    const { box, click, navigate } = renderToggle(t, { id: 'a', checked: false });
    await click();
    assert.equal(box().checked, true);

    // Changed back somewhere else, then this list refreshed directly
    await navigate({ id: 'a', checked: false });
    assert.equal(box().checked, false);
  });

  it('shows what it is saving until the save is done, even when the list comes again', async (t) => {
    const { box, holdNext, startClick, navigate } = renderToggle(t, { id: 'a', checked: false });
    const save = holdNext();
    await startClick();
    await navigate({ id: 'a', checked: false });
    assert.equal(box().checked, true);
    assert.equal(box().disabled, true);

    await save.fail();
    assert.equal(box().checked, false);
    assert.equal(box().disabled, false);
  });

  it("keeps the list's newer value when an earlier save fails", async (t) => {
    const { box, holdNext, startClick, navigate } = renderToggle(t, { id: 'a', checked: false });
    const save = holdNext();
    await startClick();
    await navigate({ id: 'a', checked: true });
    assert.equal(box().checked, true);
    assert.equal(box().disabled, true);

    await save.fail();
    assert.equal(box().checked, true);
    assert.equal(box().disabled, false);

    // The next save goes back to the row's original value, which a refresh also reports.
    const next = holdNext();
    await startClick();
    await navigate({ id: 'a', checked: false });
    assert.equal(box().disabled, true);
    await next.fail();
    assert.equal(box().checked, false);
    assert.equal(box().disabled, false);
  });
});
