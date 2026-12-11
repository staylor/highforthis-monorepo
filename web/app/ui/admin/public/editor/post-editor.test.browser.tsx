// The post editor's toolbars from the keyboard, as its client entry renders them. It runs in a
// browser (`pnpm test:browser`).
import './browser-env.fixtures.ts';
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { editorLabels } from './editor.fixtures.ts';
import { PostEditor } from './post-editor.tsx';

// the editor's changes commit on a microtask, and a selection is heard of on a task
const settle = () => new Promise<void>((resolve) => setTimeout(resolve));

const key = (name: string) =>
  new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });

const visibility = (element: Element) => getComputedStyle(element).visibility;

const tabStops = (toolbar: Element) =>
  [...toolbar.querySelectorAll('button')].map((button) => button.tabIndex);

/** The editor with the caret at the start of its one empty line. */
async function mount(t: TestContext) {
  const view = render(
    <form>
      <PostEditor editorState="" labels={editorLabels} />
    </form>
  );
  t.after(view.cleanup);
  const editor = view.$('[contenteditable]') as HTMLElement;
  await view.act(async () => {
    editor.focus();
    window.getSelection()?.collapse(editor.querySelector('p')!, 0);
    await settle();
  });
  const button = (label: string) => view.$(`button[aria-label="${label}"]`) as HTMLButtonElement;
  const toolbar = (label: string) =>
    view.$(`[role="toolbar"][aria-label="${label}"]`) as HTMLElement;
  const saved = () =>
    JSON.parse((view.$('input[name="editorState"]') as HTMLInputElement).value).root.children;
  return { ...view, editor, button, toolbar, saved };
}

describe('post editor toolbars', () => {
  it('keeps a toolbar from Tab and a screen reader until it shows', async (t) => {
    const { toolbar, button } = await mount(t);

    assert.equal(visibility(toolbar('Formatting')), 'hidden');
    assert.equal(visibility(toolbar('Block types')), 'hidden');
    // the caret is at the start of a line, where the block button is
    assert.equal(visibility(button('Block types')), 'visible');
    assert.equal(button('Block types').getAttribute('aria-expanded'), 'false');
  });

  it('formats the selection from the keyboard and gives the focus back', async (t) => {
    const { act, editor, toolbar, button, saved } = await mount(t);
    await act(async () => {
      document.execCommand('insertText', false, 'Hello world');
      await settle();
    });
    await act(async () => {
      const typed = editor.querySelector('p span')!.firstChild!;
      window.getSelection()?.setBaseAndExtent(typed, 0, typed, 5);
      await settle();
    });
    assert.equal(visibility(toolbar('Formatting')), 'visible');
    // one stop for Tab, at the first button
    assert.deepEqual(tabStops(toolbar('Formatting')), [0, -1, -1, -1, -1, -1, -1]);
    assert.equal(button('Italic').getAttribute('aria-pressed'), 'false');

    // Tab from the editor lands on Bold, and the right arrow moves to Italic
    await act(() => {
      button('Bold').focus();
      button('Bold').dispatchEvent(key('ArrowRight'));
    });
    assert.equal(document.activeElement, button('Italic'));
    assert.deepEqual(tabStops(toolbar('Formatting')), [-1, 0, -1, -1, -1, -1, -1]);
    await act(() => {
      button('Italic').dispatchEvent(key('Home'));
      document.activeElement?.dispatchEvent(key('ArrowLeft'));
    });
    assert.equal(document.activeElement, button('Code'));
    await act(() => {
      button('Code').dispatchEvent(key('End'));
      document.activeElement?.dispatchEvent(key('ArrowRight'));
      document.activeElement?.dispatchEvent(key('ArrowRight'));
    });
    assert.equal(document.activeElement, button('Italic'));

    // Enter or Space on a button is a click
    await act(async () => {
      button('Italic').click();
      await settle();
    });
    assert.equal(document.activeElement, editor);
    assert.equal(String(window.getSelection()), 'Hello');
    assert.equal(button('Italic').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(
      saved()[0].children.map((node: { text: string; format: number }) => [node.text, node.format]),
      [
        ['Hello', 2],
        [' world', 0],
      ]
    );
  });

  it('opens the block types from the keyboard and changes the line', async (t) => {
    const { act, editor, toolbar, button, saved } = await mount(t);

    // the block button keeps the focus, so Tab goes on to the block types it opened
    await act(() => {
      button('Block types').focus();
      button('Block types').click();
    });
    assert.equal(document.activeElement, button('Block types'));
    assert.equal(button('Block types').getAttribute('aria-expanded'), 'true');
    assert.equal(visibility(toolbar('Block types')), 'visible');
    assert.equal(button('Heading 2').getAttribute('aria-pressed'), 'false');
    // a picker adds a block of its own, so its button isn't on or off
    assert.equal(button('Image').hasAttribute('aria-pressed'), false);

    await act(async () => {
      button('Heading 2').focus();
      button('Heading 2').click();
      await settle();
    });
    assert.equal(document.activeElement, editor);
    assert.equal(saved()[0].tag, 'h2');
    assert.equal(button('Heading 2').getAttribute('aria-pressed'), 'true');
  });

  it('gives the focus back to the editor on Escape', async (t) => {
    const { act, editor, button } = await mount(t);

    await act(() => {
      button('Block types').focus();
      button('Block types').click();
    });
    await act(() => {
      button('Quote').focus();
      button('Quote').dispatchEvent(key('Escape'));
    });
    assert.equal(document.activeElement, editor);

    await act(() => {
      button('Block types').focus();
      button('Block types').dispatchEvent(key('Escape'));
    });
    assert.equal(document.activeElement, editor);
  });
});
