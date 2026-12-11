// The album cover picker's picks and its button. They run in a browser (`pnpm test:browser`),
// since a box's checked state and what its form submits are the browser's. Client navigation
// keeps the picker's client entry and gives it the next search's albums, as rendering the root
// again does here.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { CoverPicker } from './cover-picker.tsx';

const album = (id: string) => ({
  id,
  name: `Album ${id}`,
  artistName: 'An Artist',
  details: '2024 · 3000 × 3000',
  cover: '',
});

const addLabels = ['Add Covers', 'Add 1 Cover', 'Add 2 Covers', 'Add 3 Covers'];

/** The picker as the page renders it, with a button label for each number of covers to pick. */
function page(ids: string[]) {
  return (
    <CoverPicker
      albums={ids.map(album)}
      labels={{ add: addLabels.slice(0, ids.length + 1), adding: 'Adding Covers…' }}
    />
  );
}

function renderPicker(t: TestContext, ids: string[]) {
  const view = render(page(ids));
  t.after(view.cleanup);
  const form = () => view.$('form') as HTMLFormElement;
  const box = (id: string) => view.$(`input[name="selected"][value="${id}"]`) as HTMLInputElement;
  return {
    box,
    button: () => view.$('button[type="submit"]') as HTMLButtonElement,
    /** The covers the form would add. */
    submitted: () => new FormData(form()).getAll('selected'),
    // A click, as a person makes it, which changes the box and fires its change event
    pick: (id: string) => view.act(() => box(id).click()),
    /** The next search's albums, in the picker that's already there. */
    navigate: (next: string[]) => view.act(() => view.root.render(page(next))),
    /** Native form submission without Navigation API, where no rmx:navigation event fires. */
    nativeSubmit: () =>
      view.act(() => {
        form().dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
      }),
    /** The page shown again from the browser's back-forward cache. */
    shownFromCache: () =>
      view.act(() => {
        window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
      }),
    /**
     * The form's submission as Remix's navigation makes it: the form hears of it, and `finished`
     * settles once the page it leads to has rendered, or rejects when there's no page to render.
     * Gives what settles it.
     */
    async submit() {
      const finished = Promise.withResolvers<AbortSignal>();
      // Nothing listens for a rejection until the picker does
      finished.promise.catch(() => {});
      await view.act(() => {
        form().dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
        form().dispatchEvent(
          Object.assign(new Event('rmx:navigation', { bubbles: true }), {
            finished: finished.promise,
          })
        );
      });
      return {
        rendered: () => view.act(() => finished.resolve(new AbortController().signal)),
        failed: () => view.act(() => finished.reject(new Error('Failed to resolve frame: 502'))),
      };
    },
  };
}

const wilco = ['w1', 'w2', 'w3'];
const spoon = ['s1', 's2', 's3'];

describe('CoverPicker', () => {
  it('says how many covers are picked, and adds those', async (t) => {
    const { button, submitted, pick } = renderPicker(t, wilco);
    assert.equal(button().textContent, 'Add Covers');
    assert.equal(button().disabled, true);

    await pick('w1');
    await pick('w3');
    assert.equal(button().textContent, 'Add 2 Covers');
    assert.equal(button().disabled, false);
    assert.deepEqual(submitted(), ['w1', 'w3']);

    await pick('w1');
    assert.equal(button().textContent, 'Add 1 Cover');
    assert.deepEqual(submitted(), ['w3']);
  });

  it("counts only the next search's picks", async (t) => {
    const { button, submitted, pick, navigate } = renderPicker(t, wilco);
    await pick('w1');
    await pick('w2');

    await navigate(spoon);
    assert.equal(button().textContent, 'Add Covers');
    assert.equal(button().disabled, true);
    await pick('s1');
    assert.equal(button().textContent, 'Add 1 Cover');
    assert.deepEqual(submitted(), ['s1']);
  });

  it('forgets the picks of a search that was left', async (t) => {
    const { box, button, pick, navigate } = renderPicker(t, wilco);
    await pick('w1');

    await navigate(spoon);
    await navigate(wilco);
    assert.equal(box('w1').checked, false);
    assert.equal(button().textContent, 'Add Covers');
  });

  it('keeps the picks that are still there when the search changes', async (t) => {
    const { box, button, submitted, pick, navigate } = renderPicker(t, wilco);
    await pick('w1');
    await pick('w2');

    await navigate(['w2', 's1']);
    assert.equal(box('w2').checked, true);
    assert.equal(button().textContent, 'Add 1 Cover');
    assert.deepEqual(submitted(), ['w2']);
  });

  it('says the covers are being added until the add is done', async (t) => {
    const { button, pick, navigate, submit } = renderPicker(t, wilco);
    await pick('w1');

    const add = await submit();
    assert.equal(button().textContent, 'Adding Covers…');
    assert.equal(button().disabled, true);

    // An add that GraphQL turned down shows the page again, with the picks to try once more
    await navigate(wilco);
    await add.rendered();
    assert.equal(button().textContent, 'Add 1 Cover');
    assert.equal(button().disabled, false);
  });

  it('can add again after an add that failed without a page to show', async (t) => {
    const { box, button, submitted, pick, submit } = renderPicker(t, wilco);
    await pick('w1');

    const add = await submit();
    assert.equal(button().disabled, true);

    await add.failed();
    assert.equal(button().textContent, 'Add 1 Cover');
    assert.equal(button().disabled, false);
    assert.equal(box('w1').checked, true);
    assert.deepEqual(submitted(), ['w1']);
  });

  it('still disables during a native submit and recovers from back-forward cache', async (t) => {
    const { button, pick, nativeSubmit, shownFromCache } = renderPicker(t, wilco);
    await pick('w1');

    await nativeSubmit();
    assert.equal(button().textContent, 'Adding Covers…');
    assert.equal(button().disabled, true);

    await shownFromCache();
    assert.equal(button().textContent, 'Add 1 Cover');
    assert.equal(button().disabled, false);
  });
});
