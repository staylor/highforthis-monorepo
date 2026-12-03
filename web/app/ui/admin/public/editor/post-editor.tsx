import type { SerializedEditorState } from 'lexical';
import { clientEntry, css, on, ref, type Handle, type RemixNode } from 'remix/component';

import type { ImageUpload, Video } from '#/types/graphql.ts';
import { Icon, type IconName } from '#/ui/admin/public/icon.tsx';
import { PickerDialog, PickerModal } from '#/ui/admin/public/picker-dialog.tsx';
import { lg, text } from '#/ui/public/styles.ts';

import { AlbumSearch, type AlbumSearchLabels } from './album-search.tsx';
import { BLOCK_TYPES, createBlockToolbar, type BlockStyle } from './block-toolbar.ts';
import { createPostEditor } from './editor.ts';
import { createInlineToolbar, INLINE_FORMATS, type InlineFormat } from './inline-toolbar.ts';
import type { Store } from './store.ts';
import { theme } from './theme.ts';

// The framework-free core (editor.ts and the toolbars) hosted in a client entry. It renders the
// contenteditable element, the form field the post save reads, the placeholder, and the
// toolbars, and redraws when the core's stores change.

interface PostEditorProps {
  /** The post's saved body as JSON, as GraphQL sends it, or empty for a new post. */
  editorState: string;
  labels: {
    placeholder: string;
    /** The toolbar over selected text, and what each of its buttons does. */
    formatting: string;
    formats: Record<InlineFormat, string>;
    /** The button at the start of a line and the toolbar it opens, and what each block type is. */
    blockTypes: string;
    blocks: Record<Exclude<BlockStyle, 'album'>, string>;
    albumSearch: AlbumSearchLabels;
    media: string;
    videos: string;
    close: string;
    loading: string;
  };
}

const iconSize = '1rem';

// What a button shows. Most are icons, so each button also has a label for a screen reader.
const blockFaces: Record<Exclude<BlockStyle, 'album'>, RemixNode> = {
  h2: 'H2',
  h3: 'H3',
  'atomic-image': <Icon name="media" size={iconSize} />,
  video: <Icon name="video" size={iconSize} />,
  blockquote: <Icon name="quote" size={iconSize} />,
  bullet: <Icon name="listBullet" size={iconSize} />,
  number: <Icon name="listOrdered" size={iconSize} />,
  code: <Icon name="code" size={iconSize} />,
};

const inlineIcons: Partial<Record<InlineFormat, IconName>> = {
  bold: 'bold',
  italic: 'italic',
  underline: 'underline',
  strikethrough: 'strikethrough',
  code: 'code',
};

function inlineFace(format: InlineFormat): RemixNode {
  const icon = inlineIcons[format];
  if (icon) {
    return <Icon name={icon} size={iconSize} />;
  }
  return format === 'superscript' ? (
    <>
      X<sup>2</sup>
    </>
  ) : (
    <>
      X<sub>2</sub>
    </>
  );
}

// What floats by the caret grows from nothing when it shows, with a style attribute. Until then
// it's hidden as well, so neither Tab nor a screen reader finds a button that isn't there to see.
const floating = {
  position: 'absolute',
  scale: 0,
  visibility: 'hidden',
  transition: 'scale 150ms var(--ease), visibility 150ms',
} as const;
const shown = { scale: '1', visibility: 'visible' };

const toolbar = css({
  ...floating,
  zIndex: 50,
  borderRadius: '0.25rem',
  border: '1px solid var(--gray-200)',
  backgroundColor: '#fff',
  padding: '0.25rem',
  boxShadow: 'var(--shadow-lg)',
});

const focusRing = { outline: 'none', '&:focus-visible': { boxShadow: '0 0 0 2px var(--pink)' } };

// Dark, on gray, while its style is on
const styleButton = css({
  display: 'flex',
  minWidth: '1.75rem',
  paddingInline: '0.25rem',
  height: '1.75rem',
  cursor: 'pointer',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '0.25rem',
  color: 'var(--gray-500)',
  ...focusRing,
  '&:hover': { color: 'var(--dark)' },
  '&[aria-pressed="true"]': {
    backgroundColor: 'var(--gray-200)',
    color: 'var(--dark)',
    '&:hover': { color: 'var(--pink-text)' },
  },
});

const controls = css({
  position: 'relative',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.25rem',
  ...text.sm,
  userSelect: 'none',
});

/** A mouse press on a button leaves the focus, and so the selection, in the editor. */
function keepFocus(event: MouseEvent) {
  event.preventDefault();
  event.stopPropagation();
}

interface ToolbarButton {
  /** What it does, for a screen reader. */
  label: string;
  face: RemixNode;
  /** Whether its style is on. A button that opens a picker has no such state. */
  active?: boolean;
  press: () => void;
}

interface ToolbarProps {
  label: string;
  buttons: ToolbarButton[];
  visible: boolean;
  /** Where it floats, from the editor's top left corner. */
  top: string;
  left: string;
  /** Told of the toolbar's element once it's rendered. */
  mount?: (toolbar: HTMLElement, signal: AbortSignal) => void;
  /** Gives the focus back to the editor. */
  toEditor: () => void;
}

/**
 * A row of buttons that floats by the caret. Tab stops at one of them, and the arrow keys move
 * along the row. A press from the keyboard gives the focus back to the editor before it acts, so
 * it does what a mouse's would, and so does Escape.
 */
function Toolbar(handle: Handle<ToolbarProps>) {
  // The button Tab stops at: the one the arrow keys last moved to
  let stop = 0;

  return () => {
    const { label, buttons, visible, top, left, mount, toEditor } = handle.props;
    return (
      <div
        role="toolbar"
        aria-label={label}
        style={{ top, left, ...(visible ? shown : null) }}
        mix={[
          toolbar,
          mount && ref((node, signal) => mount(node as HTMLElement, signal)),
          on('keydown', (event) => {
            if (event.key === 'Escape') {
              toEditor();
              return;
            }
            const moves: Record<string, number | undefined> = {
              ArrowRight: stop + 1,
              ArrowLeft: stop - 1,
              Home: 0,
              End: buttons.length - 1,
            };
            const to = moves[event.key];
            if (to === undefined) {
              return;
            }
            event.preventDefault();
            stop = (to + buttons.length) % buttons.length;
            event.currentTarget.querySelectorAll('button')[stop]?.focus();
            handle.update();
          }),
        ]}
      >
        <div mix={controls}>
          {buttons.map((button, index) => (
            <button
              type="button"
              aria-label={button.label}
              aria-pressed={
                button.active === undefined ? undefined : button.active ? 'true' : 'false'
              }
              tabIndex={index === stop ? 0 : -1}
              mix={[
                styleButton,
                on('mousedown', (event) => keepFocus(event)),
                on('click', () => {
                  toEditor();
                  button.press();
                }),
              ]}
            >
              {button.face}
            </button>
          ))}
        </div>
      </div>
    );
  };
}

export const PostEditor = clientEntry(
  import.meta.url,
  function PostEditor(handle: Handle<PostEditorProps>) {
    const saved = handle.props.editorState;
    const postEditor = createPostEditor({
      theme,
      editorState: saved ? (JSON.parse(saved) as SerializedEditorState) : null,
    });
    const inline = createInlineToolbar(postEditor.editor);
    const block = createBlockToolbar(postEditor.editor);
    let field: HTMLInputElement | null = null;
    let content: HTMLElement | null = null;

    // Redraws whenever the placeholder or a toolbar changes, until the editor goes away
    const watch = (store: Store<unknown>) => {
      const unsubscribe = store.subscribe(() => handle.update());
      handle.signal.addEventListener('abort', unsubscribe);
    };
    watch(postEditor.placeholder);
    watch(inline);
    watch(block);

    const mount = (root: Element, signal: AbortSignal) => {
      if (!field) {
        return;
      }
      content = root as HTMLElement;
      const unmount = postEditor.mount(content, field);
      const unregister = block.register();
      signal.addEventListener('abort', () => {
        unregister();
        unmount();
      });
    };

    // A toolbar's button has the focus when the keyboard presses it. The selection is still in
    // the editor, which takes the focus back without moving it.
    const toEditor = () => {
      if (document.activeElement !== content) {
        content?.focus({ preventScroll: true });
      }
    };

    return () => {
      const { labels } = handle.props;
      const inlineState = inline.get();
      const blockState = block.get();
      return (
        <>
          <input
            type="hidden"
            name="editorState"
            mix={ref((node) => {
              field = node as HTMLInputElement;
            })}
          />
          {/* The negative offset makes room for the block button, which only fits on wide screens */}
          <div
            mix={css({
              position: 'relative',
              left: 0,
              margin: '20px auto',
              maxWidth: '600px',
              color: '#000',
              lineHeight: '20px',
              fontWeight: 400,
              textAlign: 'left',
              borderRadius: '10px 10px 2px 2px',
              [lg]: { left: '-1.5rem' },
            })}
          >
            <div mix={css({ position: 'relative', backgroundColor: '#fff' })}>
              {/* Lexical renders the post into this element, with admin.css's editor- classes */}
              <div
                mix={[
                  css({
                    position: 'relative',
                    minHeight: '150px',
                    resize: 'none',
                    fontSize: '15px',
                    tabSize: 1,
                    outline: 0,
                    padding: '15px 10px',
                    caretColor: '#444',
                  }),
                  ref(mount),
                ]}
                contentEditable
                role="textbox"
                aria-multiline="true"
                spellcheck
                aria-label={labels.placeholder}
              />
              {postEditor.placeholder.get() && (
                <div
                  aria-hidden="true"
                  mix={css({
                    position: 'absolute',
                    top: '15px',
                    left: '10px',
                    display: 'inline-block',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    fontSize: '15px',
                    color: 'var(--muted)',
                    userSelect: 'none',
                    pointerEvents: 'none',
                  })}
                >
                  {labels.placeholder}
                </div>
              )}
            </div>
            {/* The inline toolbar, over selected text */}
            <Toolbar
              label={labels.formatting}
              visible={inlineState.visible}
              top={`${inlineState.top}px`}
              left={`${inlineState.left}px`}
              mount={(node, signal) => signal.addEventListener('abort', inline.register(node))}
              toEditor={toEditor}
              buttons={INLINE_FORMATS.map((format) => ({
                label: labels.formats[format],
                face: inlineFace(format),
                active: inlineState.formats[format],
                press: () => inline.toggleFormat(format),
              }))}
            />
            {/* The block button at the start of a line, and the block types it opens */}
            <button
              type="button"
              aria-label={labels.blockTypes}
              aria-expanded={blockState.open ? 'true' : 'false'}
              style={{ top: `${blockState.top}px`, ...(blockState.visible ? shown : null) }}
              mix={[
                css({
                  ...floating,
                  left: '-1.875rem',
                  display: 'block',
                  borderRadius: '9999px',
                  cursor: 'pointer',
                  color: 'var(--gray-500)',
                  ...focusRing,
                  '&:hover': { color: 'var(--dark)' },
                }),
                on('mousedown', (event) => keepFocus(event)),
                on('click', () => block.toggleOpen()),
                on('keydown', (event) => {
                  if (event.key === 'Escape') {
                    toEditor();
                  }
                }),
              ]}
            >
              <Icon name={blockState.open ? 'closeCircle' : 'plusCircle'} size="1.5rem" />
            </button>
            <Toolbar
              label={labels.blockTypes}
              visible={blockState.visible && blockState.open}
              top={`${blockState.toolbarTop}px`}
              left="-1.75rem"
              toEditor={toEditor}
              buttons={BLOCK_TYPES.map((type) => ({
                label:
                  type.style === 'album' ? labels.albumSearch.album : labels.blocks[type.style],
                face: type.style === 'album' ? labels.albumSearch.album : blockFaces[type.style],
                // A block type is on or off for the line. A picker adds a block of its own.
                active: 'picker' in type ? undefined : blockState.style === type.style,
                press: () => block.choose(type.style),
              }))}
            />
          </div>
          <PickerModal
            open={blockState.picker === 'album'}
            heading={labels.albumSearch.album}
            closeLabel={labels.close}
            onClose={() => block.closePicker()}
          >
            {blockState.picker === 'album' && (
              <AlbumSearch
                labels={labels.albumSearch}
                onPick={(album) => {
                  block.insertAlbum(album);
                  block.closePicker();
                }}
              />
            )}
          </PickerModal>
          <PickerDialog
            type="image"
            open={blockState.picker === 'media'}
            onPick={(item) => {
              if (item.image) {
                block.insertImage(item.image as ImageUpload, 'FEATURE');
              }
              block.closePicker();
            }}
            onClose={() => block.closePicker()}
            heading={labels.media}
            closeLabel={labels.close}
            loadingText={labels.loading}
          />
          <PickerDialog
            type="video"
            open={blockState.picker === 'video'}
            onPick={(item) => {
              if (item.video) {
                block.insertVideo(item.video as Video);
              }
              block.closePicker();
            }}
            onClose={() => block.closePicker()}
            heading={labels.videos}
            closeLabel={labels.close}
            loadingText={labels.loading}
          />
        </>
      );
    };
  }
);
