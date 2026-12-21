import { css, type Handle, type RemixNode } from 'remix/component';

import { DEFAULT_LOCALE, englishIn, type Locale } from '#/lib/locales.ts';
import { uploadImage, type SharedImage } from '#/lib/shared-images.ts';
import type {
  AlbumNode,
  CodeNode,
  EditorState,
  ElementNode,
  HeadingNode,
  ImageNode,
  ImageUpload,
  ListEntry,
  ListNode,
  QuoteNode,
  TextNode,
  Video_VideoFragment,
  VideoNode,
} from '#/types/graphql.ts';
import { ListType } from '#/types/graphql.ts';

import { headingLooks, PostHeading, type HeadingLook } from './heading.tsx';
import { albumCoverPicture, uploadImageUrl, videoPicture } from './public/media.ts';
import { Video } from './videos.tsx';

// The bits of Lexical's text format that the editor's toolbar sets, each with the element that
// shows it. Text with several is wrapped in each, the first innermost.
const FORMATS: [bit: number, wrap: (children: RemixNode) => RemixNode][] = [
  [16, (children) => <code>{children}</code>],
  [32, (children) => <sub>{children}</sub>],
  [64, (children) => <sup>{children}</sup>],
  [4, (children) => <s>{children}</s>],
  [8, (children) => <u>{children}</u>],
  [2, (children) => <em>{children}</em>],
  [1, (children) => <strong>{children}</strong>],
];

/** Text runs with their Lexical formatting. */
function textRun(node: Pick<TextNode, 'type' | 'format' | 'text'>): RemixNode {
  if (node.type === 'linebreak') {
    return <br />;
  }
  const format = node.format ?? 0;
  return FORMATS.reduce<RemixNode>(
    (children, [bit, wrap]) => (format & bit ? wrap(children) : children),
    node.text
  );
}

function isEmptyText(nodes: TextNode[]) {
  return nodes.length === 0 || nodes.filter(({ text }) => text?.trim()).length === 0;
}

const contentImage = css({ marginBlock: '0.625rem', borderRadius: '0.5rem' });
const orderedList = css({
  marginBlock: '1.25rem',
  marginLeft: '2rem',
  listStyleType: 'decimal',
});
const unorderedList = css({
  marginBlock: '1.25rem',
  marginLeft: '2rem',
  listStyleType: 'disc',
});
const paragraph = css({ marginBottom: '1.5rem', textWrap: 'pretty' });
const quote = css({
  marginBlock: '1rem',
  borderLeft: '4px solid var(--pink)',
  padding: '0.625rem 1.25rem',
  fontFamily: 'var(--font-georgia)',
  color: 'var(--muted)',
  fontStyle: 'italic',
  textWrap: 'pretty',
});
// Code keeps its line breaks, and scrolls sideways rather than widen the post
const code = css({
  marginBlock: '1rem',
  overflowX: 'auto',
  borderRadius: '0.5rem',
  border: '1px solid var(--card-border)',
  backgroundColor: 'var(--card)',
  padding: '0.75rem 1rem',
  fontSize: '0.875rem',
  lineHeight: 1.625,
});

type Block = NonNullable<NonNullable<EditorState['root']>['children']>[number];

/** How a block's heading looks, if it shows one: an album's title looks like the third size. */
function headingLook(block: Block): HeadingLook | null {
  if (block?.type === 'album') {
    return (block as AlbumNode).albumId ? 'h3' : null;
  }
  if (block?.type !== 'heading' || isEmptyText((block as HeadingNode).children as TextNode[])) {
    return null;
  }
  const tag = (block as HeadingNode).tag as HeadingLook;
  return headingLooks.includes(tag) ? tag : 'h3';
}

/**
 * Each block's heading level in the page's outline, or 0 for a block without a heading. The
 * largest headings in a post go right under the page's title, and a smaller one goes a level
 * under the larger one before it, whichever sizes the author picked: a post written in the third
 * size alone would otherwise skip a level.
 */
function headingLevels(blocks: Block[]) {
  // the headings a block is under, each smaller than the one before it
  const over: { size: number; level: number }[] = [];
  return blocks.map((block) => {
    const look = headingLook(block);
    if (!look) {
      return 0;
    }
    const size = headingLooks.indexOf(look);
    while (over.length && over[over.length - 1].size >= size) {
      over.pop();
    }
    const level = (over[over.length - 1]?.level ?? 1) + 1;
    over.push({ size, level });
    return level;
  });
}

/** What a block of text says, without its formatting. A line break is a space. */
function plainText(block: Block) {
  if (!block || !('children' in block)) return '';
  return (block.children ?? [])
    .map((node) => {
      if (node?.type === 'linebreak') return ' ';
      return node && 'text' in node ? node.text : '';
    })
    .join('')
    .trim();
}

/** An album's block as its heading says it: who it's by and what it's called. */
function albumName({ album, ...saved }: AlbumNode) {
  const artistName = album?.artistName ?? saved.artistName;
  const name = album?.name ?? saved.name;
  return artistName && name ? `${artistName} – ${name}` : '';
}

interface ListBranch extends ListEntry {
  children: ListBranch[];
}

function listChildren(entries: ListEntry[]) {
  const roots: ListBranch[] = [];
  const nodes: ListBranch[] = entries.map((entry) => ({ ...entry, children: [] }));
  for (const node of nodes) {
    const parent = typeof node.parentIndex === 'number' ? nodes[node.parentIndex].children : roots;
    parent.push(node);
  }
  return roots;
}

function renderList(
  list: Pick<ListNode, 'listType' | 'start'>,
  children: ListBranch[],
  lang?: string
): RemixNode {
  const items: RemixNode[][] = [];
  for (const item of children) {
    if (item.type !== 'listitem') continue;
    const parts = item.children;
    if (parts.every((part) => part.type !== 'list' && !part.text?.trim())) continue;
    const content = parts.map((part) =>
      part.type === 'list' ? renderList(part, part.children) : textRun(part)
    );
    // Lexical puts an indented list in its own wrapper item after the item it belongs to.
    const previous = items.at(-1);
    if (previous && parts.every((part) => part.type === 'list')) previous.push(...content);
    else items.push(content);
  }
  if (items.length === 0) return null;
  const rows = items.map((content) => <li>{content}</li>);
  return list.listType === ListType.Number ? (
    <ol lang={lang} mix={orderedList} start={list.start ?? undefined}>
      {rows}
    </ol>
  ) : (
    <ul lang={lang} mix={unorderedList}>
      {rows}
    </ul>
  );
}

/** Each item's text, keeping adjacent formatted runs together in reading order. */
function listExcerpt(entries: ListEntry[]) {
  const items: string[] = [];
  let parent: number | null | undefined;
  for (const entry of entries) {
    const text = entry.type === 'linebreak' ? ' ' : entry.text;
    if (!text) continue;
    if (items.length && entry.parentIndex === parent) items[items.length - 1] += text;
    else items.push(text);
    parent = entry.parentIndex;
  }
  return items.map((item) => item.trim()).filter(Boolean);
}

/** A post with less prose than this can be described by its headings and lists. */
const A_SENTENCE = 40;

/**
 * Describe a post without a summary using its prose, or its headings, albums and list items
 * in reading order.
 */
export function postExcerpt(editorState?: Partial<EditorState> | null) {
  const blocks = editorState?.root?.children ?? [];
  const prose = blocks
    .filter((block) => block?.type === 'paragraph' || block?.type === 'quote')
    .map(plainText)
    .filter(Boolean)
    .join(' ');
  if (prose.length >= A_SENTENCE) {
    return prose;
  }
  const entries = blocks.flatMap((block) => {
    switch (block?.type) {
      case 'heading':
        return plainText(block);
      case 'album':
        return albumName(block as AlbumNode);
      case 'list':
        return listExcerpt((block as ListNode).entries);
      default:
        return [];
    }
  });
  return entries.filter(Boolean).join('; ') || prose || undefined;
}

/** The first picture in a post, to share it with: an album's cover, or a picture. */
export function postPicture(
  editorState?: Partial<EditorState> | null,
  site?: string
): SharedImage | undefined {
  for (const block of editorState?.root?.children ?? []) {
    if (block?.type === 'album') {
      const album = block as AlbumNode;
      if (album.album?.cover) {
        // The cover is asked for at the size the post shows it
        return { url: album.album.cover, width: 640, height: 640, alt: albumName(album) };
      }
    }
    const image =
      block?.type === 'image' && uploadImage((block as ImageNode).image, undefined, site);
    if (image) {
      return image;
    }
  }
  return undefined;
}

function postImagePicture(image: ImageUpload) {
  const crop = image.crops.find(({ width }) => width === 640) ?? image.crops[0] ?? image;
  const src = uploadImageUrl(image.destination, crop.fileName, 640);
  // Uploads can have independent crops, including square thumbnails. Only offer the
  // same framing at each resolution, allowing a pixel of rounding when scaling.
  const candidates = new Map<number, string>();
  if (crop.width && crop.height) {
    for (const { width, height, fileName } of image.crops) {
      if (width <= 0 || width > 1280 || candidates.has(width)) continue;
      if (Math.abs(height * crop.width - crop.height * width) <= Math.max(width, crop.width)) {
        candidates.set(width, fileName);
      }
    }
  }
  const srcset =
    candidates.size > 1
      ? [...candidates]
          .sort(([a], [b]) => a - b)
          .map(([width, file]) => `${uploadImageUrl(image.destination, file, width)} ${width}w`)
          .join(', ')
      : undefined;
  return {
    src,
    srcset,
    sizes: srcset ? '(min-width: 43rem) 40rem, calc(100vw - 3rem)' : undefined,
    width: crop.width ?? undefined,
    height: crop.height ?? undefined,
  };
}

/**
 * The first image rendered in a post (for `<link rel="preload">` in `<head>`) and all external
 * media origins referenced in the post body (for `<link rel="preconnect">`).
 */
export function postMediaHints(editorState?: Partial<EditorState> | null): {
  preload?: { src?: string; srcset?: string; sizes?: string };
  origins: string[];
} {
  const blocks = editorState?.root?.children ?? [];
  let preload: { src?: string; srcset?: string; sizes?: string } | undefined;
  const origins: string[] = [];

  for (const block of blocks) {
    if (block?.type === 'album') {
      const cover = (block as AlbumNode).album?.cover;
      if (cover) {
        const pic = albumCoverPicture(cover);
        origins.push(pic.src);
        if (!preload) preload = pic;
      }
    } else if (block?.type === 'image') {
      const image = (block as ImageNode).image as ImageUpload | null | undefined;
      if (image) {
        const pic = postImagePicture(image);
        origins.push(pic.src);
        if (!preload) preload = { src: pic.src, srcset: pic.srcset, sizes: pic.sizes };
      }
    } else if (block?.type === 'video') {
      const video = (block as VideoNode).video as Video_VideoFragment | null | undefined;
      if (video) {
        const pic = videoPicture(
          video.thumbnails,
          false,
          '(min-width: 43rem) 40rem, calc(100vw - 3rem)'
        );
        if (pic.src) origins.push(pic.src);
      }
    }
  }

  return { preload, origins };
}

/** Renders a post's Lexical JSON from GraphQL, without Lexical. */
export function PostContent(
  handle: Handle<{
    editorState: Partial<EditorState> | null;
    listenLabel: string;
    /** What a video's picture does, for screen readers: "Play" and the video's title. */
    playLabel: (title: string) => string;
    /** The page's language, for the links to its videos' own pages. */
    locale?: Locale;
  }>
) {
  return () => {
    const blocks = handle.props.editorState?.root?.children ?? [];
    const english = englishIn(handle.props.locale);
    const levels = headingLevels(blocks);
    // The first image shown can be on the screen as the post opens, so it loads right away
    const firstImage = blocks.findIndex(
      (elem) =>
        (elem?.type === 'album' && (elem as AlbumNode).album?.cover) ||
        (elem?.type === 'image' && (elem as ImageNode).image)
    );
    return blocks.map((elem, idx) => {
      switch (elem?.type) {
        case 'album': {
          const { albumId, album, ...saved } = elem as AlbumNode;
          if (!albumId) return null;
          // What Apple Music has for the album now, or what the post saved when it can't be asked
          const artistName = album?.artistName ?? saved.artistName;
          const name = album?.name ?? saved.name;
          const url =
            album?.url ||
            saved.url ||
            `https://music.apple.com/us/album/${encodeURIComponent(albumId)}`;
          return (
            <a key={`album-${idx}`} href={url} mix={css({ display: 'block' })}>
              <PostHeading look="h3" level={levels[idx]}>
                {artistName && name ? (
                  <>
                    {`${artistName} – `}
                    <em>{name}</em>
                  </>
                ) : (
                  handle.props.listenLabel
                )}
              </PostHeading>
              {album?.cover && (
                <img
                  mix={contentImage}
                  {...albumCoverPicture(album.cover)}
                  alt=""
                  width={640}
                  height={640}
                  fetchPriority={idx === firstImage ? 'high' : undefined}
                  loading={idx === firstImage ? undefined : 'lazy'}
                  decoding={idx === firstImage ? 'sync' : 'async'}
                />
              )}
            </a>
          );
        }
        case 'code': {
          const children = (elem as CodeNode).children as TextNode[];
          return isEmptyText(children) ? null : (
            <pre key={`pre-${idx}`} mix={code}>
              {children.map(textRun)}
            </pre>
          );
        }
        case 'heading': {
          const look = headingLook(elem);
          return look ? (
            <PostHeading key={`heading-${idx}`} look={look} level={levels[idx]} lang={english}>
              {((elem as HeadingNode).children as TextNode[]).map(textRun)}
            </PostHeading>
          ) : null;
        }
        case 'image': {
          const image = (elem as ImageNode).image as ImageUpload;
          if (!image) {
            return null;
          }
          const pic = postImagePicture(image);
          // Its size holds its place, so the text below doesn't jump down once it loads. The rest
          // load as they near the screen, rather than all at once.
          return (
            <img
              key={image.id}
              lang={image.altText ? english : undefined}
              mix={contentImage}
              alt={image.altText ?? ''}
              {...pic}
              fetchPriority={idx === firstImage ? 'high' : undefined}
              loading={idx === firstImage ? undefined : 'lazy'}
              decoding={idx === firstImage ? 'sync' : 'async'}
            />
          );
        }
        case 'list': {
          const list = elem as ListNode;
          return renderList(list, listChildren(list.entries), english);
        }
        case 'paragraph': {
          const children = (elem as ElementNode).children as TextNode[];
          return isEmptyText(children) ? null : (
            <p key={`paragraph-${idx}`} lang={english} mix={paragraph}>
              {children.map(textRun)}
            </p>
          );
        }
        case 'quote': {
          const children = (elem as QuoteNode).children as TextNode[];
          return isEmptyText(children) ? null : (
            <blockquote key={`quote-${idx}`} lang={english} mix={quote}>
              {children.map(textRun)}
            </blockquote>
          );
        }
        case 'video': {
          // a video that was deleted, or a node saved without one, loads as null
          const video = (elem as VideoNode).video as Video_VideoFragment | null;
          return video ? (
            <Video
              key={video.id}
              video={video}
              playLabel={handle.props.playLabel(video.title)}
              locale={handle.props.locale ?? DEFAULT_LOCALE}
              embed
            />
          ) : null;
        }
      }
      return null;
    });
  };
}
