import './browser-env.ts';
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { it } from 'remix/test';

import { PostEditor } from './post-editor.tsx';

it('searches from the post editor and leaves the caret below the selected album', async (t) => {
  const labels = {
    placeholder: 'Write',
    blockTypes: 'Block types',
    media: 'Media',
    videos: 'Videos',
    close: 'Close',
    loading: 'Loading',
    albumSearch: {
      album: 'Album',
      search: 'Search',
      failed: 'Failed',
      empty: 'No albums',
      loading: 'Loading',
    },
  };
  const album = {
    id: '123',
    artistName: 'Artist',
    name: 'Album name',
    url: 'https://music.apple.com/us/album/album-name/123',
    cover: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==',
  };
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(String(url));
    return Response.json({ albums: [album] });
  });

  const { $, $$, act, cleanup } = render(
    <form>
      <PostEditor editorState="" labels={labels} />
    </form>
  );
  t.after(cleanup);
  const editor = $('[contenteditable]') as HTMLElement;
  const settle = () => new Promise<void>((resolve) => setTimeout(resolve));
  await act(async () => {
    editor.focus();
    window.getSelection()?.collapse(editor.querySelector('p')!, 0);
    await settle();
  });
  const press = (element: Element) =>
    element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  await act(() => {
    press($('[aria-label="Block types"]')!);
  });
  await act(() => {
    press([...$$('[role="button"]')].find((el) => el.textContent === 'Album')!);
  });
  const search = $('dialog[open] input') as HTMLInputElement;
  // the picker opens ready to type in, not on its close button
  assert.equal(document.activeElement, search);
  await act(async () => {
    search.value = 'Album name';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    );
    await settle();
  });
  assert.equal(new URL(requests[0]).searchParams.get('search'), 'Album name');
  await t.waitFor(() =>
    assert.ok($('dialog[open] button img'), $('dialog[open]')?.textContent ?? 'closed')
  );
  await act(async () => {
    ($('dialog[open] button img')!.parentElement as HTMLButtonElement).click();
    await settle();
  });
  assert.equal($('dialog[open]'), null);
  assert.equal(editor.querySelector('h3')?.textContent, 'Artist – Album name');
  await act(async () => {
    document.execCommand('insertText', false, 'Worth a listen.');
    await settle();
  });
  const blocks = JSON.parse(($('input[name="editorState"]') as HTMLInputElement).value).root
    .children;
  // the album's catalog ID, with the title and page it had when picked
  assert.deepEqual(blocks[0], {
    type: 'album',
    version: 1,
    albumId: '123',
    artistName: 'Artist',
    name: 'Album name',
    url: 'https://music.apple.com/us/album/album-name/123',
  });
  assert.equal(blocks[1].children[0].text, 'Worth a listen.');
});
