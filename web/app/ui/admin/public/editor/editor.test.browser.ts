// The post editor without a UI framework, as the client entry hosting it gets it. It runs in a
// browser (`pnpm test:browser`).
import './browser-env.fixtures.ts';
import { $isListNode } from '@lexical/list';
import { $isHeadingNode } from '@lexical/rich-text';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isTextNode,
  PASTE_COMMAND,
  REDO_COMMAND,
  UNDO_COMMAND,
} from 'lexical';
import type { LexicalEditor, ParagraphNode } from 'lexical';
import * as assert from 'remix/assert';
import { describe, it, type TestContext } from 'remix/test';

import { createBlockToolbar } from './block-toolbar.ts';
import { image, savedImage, savedPost, savedVideo, video } from './editor.fixtures.ts';
import { createPostEditor } from './editor.ts';
import { createInlineToolbar, positionInlineToolbar } from './inline-toolbar.ts';
import { $createVideoNode } from './video-node.ts';

// a cover as the album search and the saved post's albums give it
const cover = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

/** The fields of `value` that `expected` names. */
function pick<T extends object>(value: T, expected: Partial<T>): Partial<T> {
  return Object.fromEntries(
    Object.keys(expected).map((key) => [key, value[key as keyof T]])
  ) as Partial<T>;
}

function mountEditor(t: TestContext, editorState?: typeof savedPost) {
  const root = document.createElement('div');
  root.contentEditable = 'true';
  const field = document.createElement('input');
  document.body.append(root, field);

  const postEditor = createPostEditor({ theme: {}, editorState });
  const unmount = postEditor.mount(root, field);
  t.after(() => {
    unmount();
    root.remove();
    field.remove();
  });
  return { ...postEditor, root, field, unmount, saved: () => JSON.parse(field.value) };
}

const update = (editor: LexicalEditor, fn: () => void) => editor.update(fn, { discrete: true });

// commands, and the toolbars' changes, commit on a microtask
const flush = () => new Promise((resolve) => setTimeout(resolve));

const typeText = (editor: LexicalEditor, value: string) =>
  update(editor, () => {
    const selection = $getSelection();
    if ($isRangeSelection(selection)) {
      selection.insertText(value);
    }
  });

const textOf = (editor: LexicalEditor) =>
  editor.getEditorState().read(() => $getRoot().getTextContent());

const blockTypes = (editor: LexicalEditor) =>
  editor.getEditorState().read(() =>
    $getRoot()
      .getChildren()
      .map((node) => ($isHeadingNode(node) ? node.getTag() : node.getType()))
  );

describe('post editor', () => {
  it('loads a saved post and fills the field with the JSON the save reads', (t) => {
    const { root, saved } = mountEditor(t, savedPost);

    assert.equal(root.querySelector('h3')?.textContent, 'Best albums');
    assert.equal(
      root.querySelector('img')?.getAttribute('src'),
      'https://storage.googleapis.com/wonderboymusic/2024/03/album-640x0.jpg'
    );
    assert.notEqual(root.querySelector(`img[alt="${video.title}"]`), null);

    const blocks = saved().root.children;
    assert.deepEqual(
      blocks.map((node: { type: string }) => node.type),
      ['heading', 'image', 'paragraph', 'video', 'list']
    );
    assert.deepEqual(blocks[1], savedImage);
    assert.deepEqual(blocks[3], savedVideo);
    const nested = blocks[4].children[1].children[0];
    assert.equal(root.querySelector('ul ol li')?.textContent, 'Nested');
    assert.equal(nested.start, 3);
    assert.equal(nested.children[0].children[0].text, 'Nested');
  });

  it('shows and saves an uploaded image without crops', (t) => {
    const previous = process.env.UPLOADS_URL;
    process.env.UPLOADS_URL = 'https://cdn.example.com/media/';
    t.after(() => {
      if (previous === undefined) delete process.env.UPLOADS_URL;
      else process.env.UPLOADS_URL = previous;
    });
    const original = { type: 'image', version: 1, image: { ...image, crops: [] }, size: 'FEATURE' };
    const { root, saved } = mountEditor(t, {
      root: { ...savedPost.root, children: [original] },
    });
    assert.equal(
      root.querySelector('img.editor-image')?.getAttribute('src'),
      'https://cdn.example.com/media/2024/03/album.jpg',
      root.innerHTML
    );
    assert.deepEqual(saved().root.children[0], savedImage);
  });

  it('leaves out images and videos whose media is gone, so the post can be saved', (t) => {
    const { children } = savedPost.root;
    const { saved } = mountEditor(t, {
      root: {
        ...savedPost.root,
        children: [
          ...children,
          { type: 'image', version: 1, image: null, size: 'FEATURE' },
          { type: 'video', version: 1, video: null },
        ],
      },
    } as unknown as typeof savedPost);

    assert.deepEqual(
      saved().root.children.map((node: { type: string }) => node.type),
      ['heading', 'image', 'paragraph', 'video', 'list']
    );
  });

  it('keeps an unavailable album ID when the post is reopened and saved', (t) => {
    const reference = { type: 'album', version: 1, albumId: '123' };
    const { root, saved } = mountEditor(t, {
      root: { ...savedPost.root, children: [reference] },
    });
    assert.match(root.textContent ?? '', /Apple Music · 123/);
    assert.deepEqual(saved().root.children, [reference]);
  });

  it('shows and saves the title a post has for an album Apple Music can’t be asked about', (t) => {
    const reference = {
      type: 'album',
      version: 1,
      albumId: '124',
      artistName: 'Artist',
      name: 'Kept',
      url: 'https://music.apple.com/us/album/kept/124',
    };
    const { root, saved } = mountEditor(t, {
      root: { ...savedPost.root, children: [{ ...reference, album: null }] },
    } as unknown as typeof savedPost);

    assert.equal(root.querySelector('h3')?.textContent, 'Artist – Kept');
    assert.equal(root.querySelector('h3 em')?.textContent, 'Kept');
    assert.deepEqual(saved().root.children, [reference]);
  });

  it('saves the title and page Apple Music has for an album now, over the ones the post had', (t) => {
    const album = {
      artistName: 'Artist',
      name: 'Renamed',
      url: 'https://music.example/new',
      cover,
    };
    const { saved } = mountEditor(t, {
      root: {
        ...savedPost.root,
        children: [
          { type: 'album', version: 1, albumId: '125', artistName: 'Artist', name: 'Old', album },
        ],
      },
    } as unknown as typeof savedPost);

    assert.deepEqual(saved().root.children, [
      {
        type: 'album',
        version: 1,
        albumId: '125',
        artistName: 'Artist',
        name: 'Renamed',
        url: 'https://music.example/new',
      },
    ]);
  });

  it('pastes copied image, video and album blocks as they were, and keeps saving the post', async (t) => {
    const album = { artistName: 'Artist', name: 'Record', url: 'https://music.example/126', cover };
    const { editor, root, saved } = mountEditor(t, {
      root: {
        ...savedPost.root,
        children: [
          ...savedPost.root.children,
          { type: 'album', version: 1, albumId: '126', album },
          { ...savedPost.root.children[2], children: [] },
        ],
      },
    } as unknown as typeof savedPost);
    const savedAlbum = saved().root.children.at(-2);
    // what copying the blocks puts on the clipboard: each one as the post saves it
    const clipboardData = new DataTransfer();
    clipboardData.setData(
      'application/x-lexical-editor',
      JSON.stringify({ namespace: 'HighForThis', nodes: [savedImage, savedVideo, savedAlbum] })
    );

    update(editor, () => $getRoot().getLastChildOrThrow().selectStart());
    editor.dispatchCommand(PASTE_COMMAND, new ClipboardEvent('paste', { clipboardData }));
    await flush();
    update(editor, () => {
      $getRoot().append($createParagraphNode().append($createTextNode('Still saving')));
    });

    const blocks: { type: string }[] = saved().root.children;
    for (const block of [savedImage, savedVideo, savedAlbum]) {
      assert.deepEqual(
        blocks.filter(({ type }) => type === block.type),
        [block, block]
      );
    }
    assert.equal(root.querySelectorAll('img[src$="album-640x0.jpg"]').length, 2);
    assert.equal(root.querySelectorAll(`img[alt="${video.title}"]`).length, 2);
    assert.equal(root.querySelectorAll(`img[src="${cover}"]`).length, 2);
    assert.equal(
      [...root.querySelectorAll('h3')].filter((h3) => h3.textContent === 'Artist – Record').length,
      2
    );
    assert.equal(textOf(editor).endsWith('Still saving'), true);
    assert.deepEqual(blocks.at(-1), saved().root.children.at(-1));
    assert.equal(saved().root.children.at(-1).children[0].text, 'Still saving');
  });

  it('restores the image and video IDs submitted with a failed save', (t) => {
    const blocks = [
      { imageId: 'submitted-image', size: 'FEATURE', type: 'image', version: 1 },
      { videoId: 'submitted-video', type: 'video', version: 1 },
    ];
    const { saved } = mountEditor(t, {
      root: { ...savedPost.root, children: blocks },
    } as unknown as typeof savedPost);
    assert.deepEqual(
      saved().root.children.filter(
        (node: { type: string }) => node.type === 'image' || node.type === 'video'
      ),
      blocks
    );
  });

  it('saves a pasted image or video this page hasn’t shown by its id', async (t) => {
    const { editor, saved } = mountEditor(t);
    const copied = [
      { imageId: 'image-elsewhere', size: 'FEATURE', type: 'image', version: 1 },
      { videoId: 'video-elsewhere', type: 'video', version: 1 },
    ];
    const clipboardData = new DataTransfer();
    clipboardData.setData(
      'application/x-lexical-editor',
      JSON.stringify({ namespace: 'HighForThis', nodes: copied })
    );

    update(editor, () => $getRoot().selectStart());
    editor.dispatchCommand(PASTE_COMMAND, new ClipboardEvent('paste', { clipboardData }));
    await flush();

    assert.deepEqual(
      saved().root.children.filter(({ type }: { type: string }) => type !== 'paragraph'),
      copied
    );
  });

  it('starts a new post with an empty paragraph and shows the placeholder until there is text', (t) => {
    const { editor, placeholder } = mountEditor(t);
    assert.deepEqual(blockTypes(editor), ['paragraph']);
    assert.ok(placeholder.get());

    update(editor, () => $getRoot().selectStart());
    typeText(editor, 'Hello');

    assert.equal(placeholder.get(), false);
  });

  it('undoes and redoes edits', async (t) => {
    const { editor, saved } = mountEditor(t);
    update(editor, () => $getRoot().selectStart());
    typeText(editor, 'Hello');

    editor.dispatchCommand(UNDO_COMMAND, undefined);
    await flush();
    assert.equal(textOf(editor), '');
    assert.deepEqual(saved().root.children[0].children, []);

    editor.dispatchCommand(REDO_COMMAND, undefined);
    await flush();
    assert.equal(textOf(editor), 'Hello');
  });

  it('lets go of the element and the field when unmounted', (t) => {
    const { editor, field, unmount } = mountEditor(t);
    const before = field.value;

    unmount();
    update(editor, () => {
      ($getRoot().getFirstChildOrThrow() as ParagraphNode).append($createTextNode('Later'));
    });

    assert.equal(editor.getRootElement(), null);
    assert.equal(field.value, before);
  });

  it('plays a video in place when its thumbnail is clicked', (t) => {
    const { editor } = mountEditor(t);
    // the video's DOM, outside the page, so the test doesn't load the player
    let dom: HTMLElement = document.createElement('div');
    update(editor, () => {
      dom = $createVideoNode(video).createDOM();
    });
    const thumbnail = dom.querySelector(`a:has(img[alt="${video.title}"])`) as HTMLElement;
    assert.equal(thumbnail.getAttribute('href'), `/video/${video.slug}`);

    thumbnail.click();

    assert.equal(
      thumbnail.querySelector('iframe')?.getAttribute('src'),
      `https://www.youtube.com/embed/${video.dataId}?autoplay=1`
    );
  });
});

describe('block toolbar', () => {
  function setup(t: TestContext, editorState?: typeof savedPost) {
    const mounted = mountEditor(t, editorState);
    const toolbar = createBlockToolbar(mounted.editor);
    t.after(toolbar.register());
    return { ...mounted, toolbar };
  }

  it('shows at the start of a line, with the line’s block type', (t) => {
    const { editor, toolbar } = setup(t, savedPost);

    update(editor, () => ($getRoot().getFirstChildOrThrow() as ParagraphNode).selectStart());
    assert.deepEqual(pick(toolbar.get(), { visible: true, open: true, style: 'h3' }), {
      visible: true,
      open: true,
      style: 'h3',
    });

    update(editor, () => {
      const text = ($getRoot().getFirstChildOrThrow() as ParagraphNode).getFirstChild();
      if ($isTextNode(text)) {
        text.select(2, 2);
      }
    });
    assert.deepEqual(pick(toolbar.get(), { visible: false, open: false }), {
      visible: false,
      open: false,
    });
  });

  it('opens and closes on the button at the start of a paragraph', (t) => {
    const { editor, toolbar } = setup(t);
    update(editor, () => $getRoot().selectStart());
    assert.deepEqual(pick(toolbar.get(), { visible: true, open: false, style: '' }), {
      visible: true,
      open: false,
      style: '',
    });

    toolbar.toggleOpen();
    assert.ok(toolbar.get().open);
    toolbar.toggleOpen();
    assert.equal(toolbar.get().open, false);
  });

  it('changes the line’s block type, and back to a paragraph', async (t) => {
    const { editor, toolbar } = setup(t);
    update(editor, () => $getRoot().selectStart());

    toolbar.choose('h2');
    await flush();
    assert.deepEqual(blockTypes(editor), ['h2']);
    assert.equal(toolbar.get().style, 'h2');
    toolbar.choose('h2');
    await flush();
    assert.deepEqual(blockTypes(editor), ['paragraph']);

    toolbar.choose('number');
    await flush();
    assert.equal(
      editor.getEditorState().read(() => {
        const list = $getRoot().getFirstChild();
        return $isListNode(list) ? list.getListType() : null;
      }),
      'number'
    );
  });

  it('inserts the image picked for an empty line, with a new line after it', async (t) => {
    const { editor, toolbar, saved } = setup(t);
    update(editor, () => $getRoot().selectStart());

    toolbar.choose('atomic-image');
    assert.equal(toolbar.get().picker, 'media');
    toolbar.insertImage(image, 'FEATURE');
    toolbar.closePicker();
    await flush();

    assert.equal(toolbar.get().picker, null);
    assert.deepEqual(saved().root.children[0], savedImage);
    assert.deepEqual(blockTypes(editor), ['image', 'paragraph']);
  });

  it('inserts the video picked above a line with text', async (t) => {
    const { editor, toolbar, saved } = setup(t);
    update(editor, () => {
      const line = $getRoot().getFirstChildOrThrow() as ParagraphNode;
      line.append($createTextNode('Watch this'));
      line.selectStart();
    });

    toolbar.choose('video');
    assert.equal(toolbar.get().picker, 'video');
    toolbar.insertVideo(video);
    await flush();

    assert.deepEqual(saved().root.children[0], savedVideo);
    assert.equal(
      editor.getEditorState().read(() => {
        const line = $getRoot().getLastChild();
        return $isElementNode(line) ? line.getTextContent() : null;
      }),
      'Watch this'
    );
  });
});

describe('inline toolbar', () => {
  it('shows over selected text, formats it, and hides when the selection collapses', async (t) => {
    const { editor, root, saved } = mountEditor(t, savedPost);
    const toolbar = createInlineToolbar(editor);
    t.after(toolbar.register(document.createElement('div')));
    // "Key tracks:", in bold
    const bold = root.querySelector('p strong')?.firstChild as Text;

    // select "Key", in the page and in the editor
    window.getSelection()?.setBaseAndExtent(bold, 0, bold, 3);
    update(editor, () => {
      const text = ($getRoot().getChildAtIndex(2) as ParagraphNode | null)?.getFirstChild();
      if ($isTextNode(text)) {
        text.select(0, 3);
      }
    });
    assert.equal(toolbar.get().visible, true);
    assert.equal(toolbar.get().formats.italic, false);

    toolbar.toggleFormat('italic');
    await flush();
    assert.deepEqual(pick(toolbar.get().formats, { bold: true, italic: true }), {
      bold: true,
      italic: true,
    });
    assert.deepEqual(pick(saved().root.children[2].children[0], { text: 'Key', format: 3 }), {
      text: 'Key',
      format: 3,
    });

    update(editor, () => $getRoot().selectStart());
    assert.equal(toolbar.get().visible, false);
  });

  const rect = (left: number, top: number, width: number) =>
    ({ left, top, width, height: 20 }) as DOMRect;

  it('centers above a selection narrower than itself', () => {
    assert.deepEqual(positionInlineToolbar(rect(300, 200, 40), rect(100, 100, 600), 100), {
      left: 170,
      top: 58,
      flush: false,
    });
  });

  it('stays inside the editor’s left edge', () => {
    assert.deepEqual(positionInlineToolbar(rect(110, 200, 20), rect(100, 100, 600), 100), {
      left: 0,
      top: 58,
      flush: true,
    });
  });
});
