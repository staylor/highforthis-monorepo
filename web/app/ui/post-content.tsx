import { gql } from 'graphql-tag';
import { css, type Handle, type RemixNode } from 'remix/component';

import { DEFAULT_LOCALE, englishIn, type Locale } from '#/lib/locales.ts';
import { uploadImage, type SharedImage } from '#/lib/shared-images.ts';
import type { PostContent_EditorStateFragment } from '#/types/graphql.ts';
import { ListType } from '#/types/graphql.ts';

import { headingLooks, PostHeading, type HeadingLook } from './heading.tsx';
import { albumCoverPicture, uploadImageUrl } from './public/media.ts';
import { Video, videoFragment } from './videos.tsx';

export const postContentFragment = gql`
  fragment PostContent_editorState on EditorState {
    root {
      children {
        ... on ElementNodeType {
          type
          children {
            ... on LinebreakNode {
              type
            }
            ... on TextNode {
              format
              text
              type
            }
          }
        }
        ... on HeadingNode {
          tag
        }
        ... on AlbumNode {
          albumId
          artistName
          name
          type
          url
          album {
            id
            artistName
            cover(size: 640)
            name
            url
          }
        }
        ... on ImageNode {
          image {
            id
            altText
            destination
            fileName
            height
            width
            crops {
              fileName
              height
              width
            }
          }
        }
        ... on VideoNode {
          video {
            ...Video_video
          }
        }
        ... on ListNode {
          listType
          start
          entries {
            format
            listType
            parentIndex
            start
            text
            type
          }
        }
      }
    }
  }
  ${videoFragment}
`;

// A node of a kind the fragment doesn't select comes back empty, and is left out with the nulls.
// `in` can then tell the kinds apart by their fields, so reading one that isn't selected
// doesn't compile.
type Selected<T> = Exclude<NonNullable<T>, Record<PropertyKey, never>>;

function selected<T extends object | null>(nodes?: readonly T[] | null) {
  return (nodes ?? []).filter((node): node is Selected<T> => node !== null && 'type' in node);
}

type EditorState = PostContent_EditorStateFragment;
type Block = Selected<NonNullable<NonNullable<EditorState['root']>['children']>[number]>;
type AlbumBlock = Extract<Block, { album: unknown }>;
type ListBlock = Extract<Block, { entries: unknown }>;
type ListEntry = ListBlock['entries'][number];
type Image = NonNullable<Extract<Block, { image: unknown }>['image']>;
type Inline = Selected<NonNullable<Extract<Block, { children: unknown }>['children']>[number]>;

const blocksOf = (editorState?: EditorState | null) => selected(editorState?.root?.children);

/** The text runs and line breaks of a block of text. */
const inlinesOf = (block: Block): Inline[] => ('children' in block ? selected(block.children) : []);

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
function textRun(node: Inline | ListEntry): RemixNode {
  if (node.type === 'linebreak') {
    return <br />;
  }
  if (!('text' in node)) {
    return null;
  }
  const format = node.format ?? 0;
  return FORMATS.reduce<RemixNode>(
    (children, [bit, wrap]) => (format & bit ? wrap(children) : children),
    node.text
  );
}

const isEmptyText = (nodes: Inline[]) => !nodes.some((node) => 'text' in node && node.text?.trim());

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

/** How a block's heading looks, if it shows one: an album's title looks like the third size. */
function headingLook(block: Block): HeadingLook | null {
  if ('album' in block) {
    return block.albumId ? 'h3' : null;
  }
  if (!('tag' in block) || isEmptyText(inlinesOf(block))) {
    return null;
  }
  return headingLooks.find((look) => look === block.tag) ?? 'h3';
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
  return inlinesOf(block)
    .map((node) => {
      if (node.type === 'linebreak') return ' ';
      return 'text' in node ? node.text : '';
    })
    .join('')
    .trim();
}

/** An album's block as its heading says it: who it's by and what it's called. */
function albumName({ album, ...saved }: AlbumBlock) {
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
  list: Pick<ListEntry, 'listType' | 'start'>,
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
export function postExcerpt(editorState?: EditorState | null) {
  const blocks = blocksOf(editorState);
  const prose = blocks
    .filter((block) => block.type === 'paragraph' || block.type === 'quote')
    .map(plainText)
    .filter(Boolean)
    .join(' ');
  if (prose.length >= A_SENTENCE) {
    return prose;
  }
  const entries = blocks.flatMap((block) => {
    if ('tag' in block) return plainText(block);
    if ('album' in block) return albumName(block);
    return 'entries' in block ? listExcerpt(block.entries) : [];
  });
  return entries.filter(Boolean).join('; ') || prose || undefined;
}

/** The first picture in a post, to share it with: an album's cover, or a picture. */
export function postPicture(
  editorState?: EditorState | null,
  site?: string
): SharedImage | undefined {
  for (const block of blocksOf(editorState)) {
    if ('album' in block && block.album?.cover) {
      // The cover is asked for at the size the post shows it
      return { url: block.album.cover, width: 640, height: 640, alt: albumName(block) };
    }
    const image = 'image' in block && uploadImage(block.image, undefined, site);
    if (image) {
      return image;
    }
  }
  return undefined;
}

function postImagePicture(image: Image) {
  const crop = image.crops.find(({ width }) => width === 640) ?? image.crops[0] ?? image;
  const src = uploadImageUrl(image.destination, crop.fileName);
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
          .map(([width, file]) => `${uploadImageUrl(image.destination, file)} ${width}w`)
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

/** The first image rendered in a post, for `<link rel="preload">` in `<head>`. */
export function postMediaPreload(
  editorState?: EditorState | null
): { src?: string; srcset?: string; sizes?: string } | undefined {
  for (const block of blocksOf(editorState)) {
    if ('album' in block && block.album?.cover) {
      return albumCoverPicture(block.album.cover);
    }
    if ('image' in block && block.image) {
      const { src, srcset, sizes } = postImagePicture(block.image);
      return { src, srcset, sizes };
    }
  }
  return undefined;
}

/** Renders a post's Lexical JSON from GraphQL, without Lexical. */
export function PostContent(
  handle: Handle<{
    editorState: EditorState | null;
    listenLabel: string;
    /** What a video's picture does, for screen readers: "Play" and the video's title. */
    playLabel: (title: string) => string;
    /** The page's language, for the links to its videos' own pages. */
    locale?: Locale;
  }>
) {
  return () => {
    const blocks = blocksOf(handle.props.editorState);
    const english = englishIn(handle.props.locale);
    const levels = headingLevels(blocks);
    // The first image shown can be on the screen as the post opens, so it loads right away
    const firstImage = blocks.findIndex(
      (elem) => ('album' in elem && elem.album?.cover) || ('image' in elem && elem.image)
    );
    return blocks.map((elem, idx) => {
      if ('album' in elem) {
        const { albumId, album, ...saved } = elem;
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
      if ('tag' in elem) {
        const look = headingLook(elem);
        return look ? (
          <PostHeading key={`heading-${idx}`} look={look} level={levels[idx]} lang={english}>
            {inlinesOf(elem).map(textRun)}
          </PostHeading>
        ) : null;
      }
      if ('image' in elem) {
        const { image } = elem;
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
      if ('entries' in elem) {
        return renderList(elem, listChildren(elem.entries), english);
      }
      if ('video' in elem) {
        // a video that was deleted, or a node saved without one, loads as null
        const { video } = elem;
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
      const children = inlinesOf(elem);
      if (isEmptyText(children)) return null;
      switch (elem.type) {
        case 'code':
          return (
            <pre key={`pre-${idx}`} mix={code}>
              {children.map(textRun)}
            </pre>
          );
        case 'paragraph':
          return (
            <p key={`paragraph-${idx}`} lang={english} mix={paragraph}>
              {children.map(textRun)}
            </p>
          );
        case 'quote':
          return (
            <blockquote key={`quote-${idx}`} lang={english} mix={quote}>
              {children.map(textRun)}
            </blockquote>
          );
        default:
          return null;
      }
    });
  };
}
