import { gql } from 'graphql-tag';
import { css, type Handle, type RemixNode } from 'remix/component';

import { uploadImage, type SharedImage } from '#/lib/shared-images.ts';
import { ListType } from '#/types/graphql.ts';
import type {
  AlbumNode,
  CodeNode,
  EditorState,
  ElementNode,
  HeadingNode,
  ImageNode,
  ImageUpload,
  ListItemNode,
  ListNode,
  QuoteNode,
  TextNode,
  Video as VideoType,
  VideoNode,
} from '#/types/graphql.ts';

import { headingLooks, PostHeading, type HeadingLook } from './heading.tsx';
import { uploadUrl } from './public/media.ts';
import { Video } from './videos.tsx';

export const linebreakNodeFragment = gql`
  fragment TextNodes_linebreakNode on LinebreakNode {
    type
    version
  }
`;

export const textNodeFragment = gql`
  fragment TextNodes_textNode on TextNode {
    detail
    format
    mode
    style
    text
    textFormat
    textStyle
    type
    version
  }
`;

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
function textNodes(nodes: TextNode[]): RemixNode[] {
  return nodes.map((node) => {
    if (node.type === 'linebreak') {
      return <br />;
    }
    const format = node.format ?? 0;
    return FORMATS.reduce<RemixNode>(
      (children, [bit, wrap]) => (format & bit ? wrap(children) : children),
      node.text
    );
  });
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
const paragraph = css({ marginBottom: '1.5rem' });
const quote = css({
  marginBlock: '1rem',
  borderLeft: '4px solid var(--pink)',
  padding: '0.625rem 1.25rem',
  fontFamily: 'var(--font-georgia)',
  color: 'var(--muted)',
  fontStyle: 'italic',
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
        return ((block as ListNode).children ?? []).map(plainText);
      default:
        return [];
    }
  });
  return entries.filter(Boolean).join('; ') || prose || undefined;
}

/** The first picture in a post, to share it with: an album's cover, or a picture. */
export function postPicture(editorState?: Partial<EditorState> | null): SharedImage | undefined {
  for (const block of editorState?.root?.children ?? []) {
    if (block?.type === 'album') {
      const album = block as AlbumNode;
      if (album.album?.cover) {
        // The cover is asked for at the size the post shows it
        return { url: album.album.cover, width: 640, height: 640, alt: albumName(album) };
      }
    }
    const image = block?.type === 'image' && uploadImage((block as ImageNode).image);
    if (image) {
      return image;
    }
  }
  return undefined;
}

/** Renders a post's Lexical JSON from GraphQL, without Lexical. */
export function PostContent(
  handle: Handle<{
    editorState: Partial<EditorState>;
    listenLabel: string;
    /** What a video's picture does, for screen readers: "Play" and the video's title. */
    playLabel: (title: string) => string;
  }>
) {
  return () => {
    const blocks = handle.props.editorState.root?.children ?? [];
    const levels = headingLevels(blocks);
    // The first image shown can be on the screen as the post opens, so it loads right away
    const firstImage = blocks.findIndex(
      (elem) =>
        (elem?.type === 'album' && (elem as AlbumNode).album?.cover) ||
        (elem?.type === 'image' && (elem as ImageNode).image?.crops?.length)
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
                  src={album.cover}
                  alt=""
                  width={640}
                  height={640}
                  loading={idx === firstImage ? undefined : 'lazy'}
                  decoding="async"
                />
              )}
            </a>
          );
        }
        case 'code': {
          const children = (elem as CodeNode).children as TextNode[];
          return isEmptyText(children) ? null : (
            <pre key={`pre-${idx}`} mix={code}>
              {textNodes(children)}
            </pre>
          );
        }
        case 'heading': {
          const look = headingLook(elem);
          return look ? (
            <PostHeading key={`heading-${idx}`} look={look} level={levels[idx]}>
              {textNodes((elem as HeadingNode).children as TextNode[])}
            </PostHeading>
          ) : null;
        }
        case 'image': {
          const image = (elem as ImageNode).image as ImageUpload;
          if (!image?.crops?.length) {
            return null;
          }
          const crop = image.crops.find(({ width }) => width === 640) || image.crops[0];
          // Its size holds its place, so the text below doesn't jump down once it loads. The rest
          // load as they near the screen, rather than all at once.
          return (
            <img
              key={image.id}
              mix={contentImage}
              alt={image.altText ?? ''}
              src={uploadUrl(image.destination, crop.fileName)}
              width={crop.width}
              height={crop.height}
              loading={idx === firstImage ? undefined : 'lazy'}
              decoding="async"
            />
          );
        }
        case 'list': {
          const list = elem as ListNode;
          const items = (list.children as ListItemNode[])
            .filter((item) => !isEmptyText(item.children as TextNode[]))
            .map((item) => <li>{textNodes(item.children as TextNode[])}</li>);
          if (items.length === 0) {
            return null;
          }
          return list.listType === ListType.Number ? (
            <ol key={`list-${idx}`} mix={orderedList} start={list.start ?? undefined}>
              {items}
            </ol>
          ) : (
            <ul key={`list-${idx}`} mix={unorderedList}>
              {items}
            </ul>
          );
        }
        case 'paragraph': {
          const children = (elem as ElementNode).children as TextNode[];
          return isEmptyText(children) ? null : (
            <p key={`paragraph-${idx}`} mix={paragraph}>
              {textNodes(children)}
            </p>
          );
        }
        case 'quote': {
          const children = (elem as QuoteNode).children as TextNode[];
          return isEmptyText(children) ? null : (
            <blockquote key={`quote-${idx}`} mix={quote}>
              {textNodes(children)}
            </blockquote>
          );
        }
        case 'video': {
          // a video that was deleted, or a node saved without one, loads as null
          const video = (elem as VideoNode).video as VideoType | null;
          return video ? (
            <Video
              key={video.id}
              video={video}
              playLabel={handle.props.playLabel(video.title)}
              embed
            />
          ) : null;
        }
      }
      return null;
    });
  };
}
