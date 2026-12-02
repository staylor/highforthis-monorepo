import { gql } from 'graphql-tag';
import { css, type Handle, type RemixNode } from 'remix/component';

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

import { Heading1, Heading2, Heading3, Heading4 } from './heading.tsx';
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

const headings = {
  h1: Heading1,
  h2: Heading2,
  h3: Heading3,
  h4: Heading4,
} as const;

/** Renders a post's Lexical JSON from GraphQL, without Lexical. */
export function PostContent(
  handle: Handle<{ editorState: Partial<EditorState>; listenLabel: string }>
) {
  return () => {
    const blocks = handle.props.editorState.root?.children ?? [];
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
              <Heading3>
                {artistName && name ? (
                  <>
                    {`${artistName} – `}
                    <em>{name}</em>
                  </>
                ) : (
                  handle.props.listenLabel
                )}
              </Heading3>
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
          const heading = elem as HeadingNode;
          const children = heading.children as TextNode[];
          if (isEmptyText(children)) {
            return null;
          }
          const Component = headings[heading.tag as keyof typeof headings] ?? Heading3;
          return <Component key={`heading-${idx}`}>{textNodes(children)}</Component>;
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
          return video ? <Video key={video.id} video={video} embed /> : null;
        }
      }
      return null;
    });
  };
}
