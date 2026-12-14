// The post editor's artist tags field. Runs in a browser (`pnpm test:browser`) to cover Enter key
// handling, duplicate checks and client-navigation updates across saves.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { TagsInput } from './tags-input.tsx';

type Tag = { label: string; value: string };

function renderTags(t: TestContext, initial: Tag[]) {
  const element = (tags: Tag[]) => (
    <form>
      <TagsInput
        name="artists"
        tags={tags}
        placeholder="Add an artist"
        removeLabel="Remove {{tag}}"
      />
    </form>
  );
  const view = render(element(initial));
  t.after(view.cleanup);
  const input = () => view.$('input[type="text"]') as HTMLInputElement;
  return {
    submitted: () => new FormData(view.$('form') as HTMLFormElement).getAll('artists'),
    labels: () =>
      Array.from(view.container.querySelectorAll('button'), (button) =>
        button.getAttribute('aria-label')
      ),
    add: (tag: string) =>
      view.act(() => {
        const field = input();
        field.value = tag;
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      }),
    navigate: (next: Tag[]) => view.act(() => view.root.render(element(next))),
  };
}

describe('TagsInput', () => {
  it('ignores case-insensitive name duplicates and case-insensitive slug: duplicates', async (t) => {
    const { add, submitted } = renderTags(t, [{ label: 'Wilco', value: 'slug:wilco' }]);

    await add('wilco');
    await add('Slug:wilco');
    await add('SLUG: wilco');
    assert.deepEqual(submitted(), ['slug:wilco']);

    await add('slug:low-2');
    assert.deepEqual(submitted(), ['slug:wilco', 'slug:low-2']);
  });

  it('adopts canonical server tags after a save while keeping unsaved edits on unchanged props', async (t) => {
    const initial = [{ label: 'Wilco', value: 'slug:wilco' }];
    const { add, labels, navigate, submitted } = renderTags(t, initial);

    await add('slug:low-2');
    assert.deepEqual(submitted(), ['slug:wilco', 'slug:low-2']);
    assert.deepEqual(labels(), ['Remove Wilco', 'Remove slug:low-2']);

    // Re-rendering with unchanged props (such as dismissing a notice) keeps the unsaved tag
    await navigate([{ label: 'Wilco', value: 'slug:wilco' }]);
    assert.deepEqual(submitted(), ['slug:wilco', 'slug:low-2']);

    // After a save, the server sends back canonical labels and slug: values
    await navigate([
      { label: 'Wilco', value: 'slug:wilco' },
      { label: 'Low', value: 'slug:low-2' },
    ]);
    assert.deepEqual(submitted(), ['slug:wilco', 'slug:low-2']);
    assert.deepEqual(labels(), ['Remove Wilco', 'Remove Low']);
  });

  it('ignores Enter during IME composition without clearing the field', async (t) => {
    const { add, submitted } = renderTags(t, [{ label: 'Wilco', value: 'slug:wilco' }]);
    const field = document.querySelector('input[type="text"]') as HTMLInputElement;
    field.value = '坂本';

    const composing = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    });
    field.dispatchEvent(composing);
    assert.equal(composing.defaultPrevented, false);
    assert.equal(field.value, '坂本');
    assert.deepEqual(submitted(), ['slug:wilco']);

    // Safari WebKit bug 165004: isComposing is false on confirming Enter, with keyCode 229
    const safariConfirm = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(safariConfirm, 'keyCode', { value: 229 });
    field.dispatchEvent(safariConfirm);
    assert.equal(safariConfirm.defaultPrevented, false);
    assert.equal(field.value, '坂本');
    assert.deepEqual(submitted(), ['slug:wilco']);

    await add('坂本龍一');
    assert.deepEqual(submitted(), ['slug:wilco', '坂本龍一']);
  });
});
