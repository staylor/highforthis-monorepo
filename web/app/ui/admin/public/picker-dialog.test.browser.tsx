// The media picker's paging. It runs in a browser (`pnpm test:browser`), since whether its list
// can scroll is the browser's to say, with the pages it asks for answered here.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { PickerDialog, type MediaPickerItem } from './picker-dialog.tsx';

const item = (id: string): MediaPickerItem => ({
  id,
  title: `Upload ${id}`,
  thumb: null,
  preview: null,
});

// Pages too short to scroll in any window: the picker has to ask for the next one itself
const pages: Record<string, { items: MediaPickerItem[]; endCursor: string; hasNextPage: boolean }> =
  {
    '': { items: [item('a'), item('b')], endCursor: 'c1', hasNextPage: true },
    c1: { items: [item('c'), item('d')], endCursor: 'c2', hasNextPage: true },
    c2: { items: [item('e')], endCursor: 'c3', hasNextPage: false },
  };

function renderPicker(t: TestContext, open: boolean) {
  const requested: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const cursor = new URL(String(input)).searchParams.get('cursor') ?? '';
    requested.push(cursor);
    return Response.json(pages[cursor]);
  }) as typeof fetch;
  const view = render(
    <PickerDialog
      type="image"
      open={open}
      onPick={() => {}}
      onClose={() => {}}
      heading="Media"
      closeLabel="Close"
      loadingText="Loading…"
    />
  );
  t.after(() => {
    globalThis.fetch = realFetch;
    view.cleanup();
  });
  const titles = () => Array.from(view.$$('dialog button span'), (span) => span.textContent);
  /** Lets the picker's requests and renders run until `done` says they have, or gives up. */
  async function until(done: () => boolean) {
    for (let tries = 0; tries < 50 && !done(); tries += 1) {
      await view.act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    }
  }
  return { requested, titles, until };
}

describe('PickerDialog', () => {
  it('loads pages until the list is long enough to scroll, or there are no more', async (t) => {
    const { requested, titles, until } = renderPicker(t, true);

    await until(() => titles().length === 5);
    assert.deepEqual(titles(), ['Upload a', 'Upload b', 'Upload c', 'Upload d', 'Upload e']);
    assert.deepEqual(requested, ['', 'c1', 'c2']);
  });

  it('asks for nothing while it’s closed', async (t) => {
    const { requested, until } = renderPicker(t, false);

    await until(() => requested.length > 0);
    assert.deepEqual(requested, []);
  });

  it('retries loading when closed and reopened after a transient failure', async (t) => {
    let attempts = 0;
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
      attempts += 1;
      if (attempts === 1) {
        return new Response('down', { status: 502 });
      }
      const cursor = new URL(String(input)).searchParams.get('cursor') ?? '';
      return Response.json(pages[cursor]);
    }) as typeof fetch;

    const dialog = (open: boolean) => (
      <PickerDialog
        type="image"
        open={open}
        onPick={() => {}}
        onClose={() => {}}
        heading="Media"
        closeLabel="Close"
        loadingText="Loading…"
      />
    );
    const view = render(dialog(true));
    t.after(() => {
      globalThis.fetch = realFetch;
      view.cleanup();
    });

    for (let i = 0; i < 5; i += 1) {
      await view.act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    }
    assert.equal(attempts, 1);

    await view.act(() => view.root.render(dialog(false)));
    await view.act(() => view.root.render(dialog(true)));
    for (let tries = 0; tries < 50 && view.$$('dialog button span').length < 5; tries += 1) {
      await view.act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    }
    assert.equal(view.$$('dialog button span').length, 5);
  });

  it('supports light-dismiss via closedby="any" and falls back to backdrop-only clicks', async (t) => {
    let closed = 0;
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => Response.json(pages.c2)) as typeof fetch;

    const picker = (open: boolean) => (
      <PickerDialog
        type="image"
        open={open}
        onPick={() => {}}
        onClose={() => {
          closed += 1;
          view.root.render(picker(false));
        }}
        heading="Media"
        closeLabel="Close"
        loadingText="Loading…"
      />
    );
    const view = render(picker(true));
    const descriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'closedBy');
    t.after(() => {
      if (descriptor) {
        Object.defineProperty(HTMLDialogElement.prototype, 'closedBy', descriptor);
      }
      globalThis.fetch = realFetch;
      view.cleanup();
    });

    const dialog = view.$('dialog') as HTMLDialogElement;
    assert.equal(dialog.getAttribute('closedby'), 'any');
    if ('closedBy' in dialog) {
      assert.equal(dialog.closedBy, 'any');
    }
    assert.equal(dialog.open, true);

    // Exercise the bounding-rect fallback for browsers without native closedBy (e.g. older Safari)
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'closedBy');
    const rect = dialog.getBoundingClientRect();

    // Clicking inside the dialog's own padding must not close it
    await view.act(() => {
      dialog.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          clientX: rect.left + 4,
          clientY: rect.top + 4,
        })
      );
    });
    assert.equal(dialog.open, true);
    assert.equal(closed, 0);

    // Clicking outside the dialog's box (on ::backdrop) closes it and notifies onClose
    await view.act(
      () =>
        new Promise<void>((resolve) => {
          dialog.addEventListener('close', () => resolve(), { once: true });
          dialog.dispatchEvent(
            new MouseEvent('click', {
              bubbles: true,
              clientX: rect.left - 10,
              clientY: rect.top - 10,
            })
          );
        })
    );
    assert.equal(dialog.open, false);
    assert.equal(closed, 1);
  });
});
