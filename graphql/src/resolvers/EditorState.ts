import {
  BREAK,
  visit,
  type ASTNode,
  type FragmentDefinitionNode,
  type GraphQLResolveInfo,
  type InlineFragmentNode,
} from 'graphql';
import { inList } from 'remix/data-table';
import type { ListEntry, ListType, Resolvers } from 'types/graphql';

import { createLogger } from '@highforthis/shared/logger';

import { artworkUrl, getAlbums, hasAppleMusicKeys } from '#/appleMusic';
import { requireAdmin } from '#/authorization';
import { batchBy } from '#/database/batch';
import db from '#/database/db';
import { mediaDetails, mediaUploads, videos, videoThumbnailRows } from '#/database/tables';
import { refreshed } from '#/utils/cache';

import { resolveType } from './utils/helpers';

/** A node of a post's editor state, as Lexical saved it: the fields resolvers read */
export interface EditorNodeData {
  children?: EditorNodeData[] | null;
  type?: string;
  text?: string;
  format?: number | string;
  listType?: ListType;
  start?: number;
  albumId?: string;
  // an album's artist, name and Apple Music page, as they were when the post was saved
  artistName?: string;
  name?: string;
  url?: string;
  imageId?: string;
  videoId?: string;
}

// A post's images load in one query, with their crops, instead of a query each and a query per
// image from ImageUpload.crops, and its videos in another
const loadImage = batchBy('id', (ids: string[]) =>
  db.findMany(mediaUploads, { where: inList('id', ids), with: { crops: mediaDetails.crops } })
);
const loadVideo = batchBy('id', (ids: string[]) =>
  db.findMany(videos, { where: inList('id', ids), with: { thumbnails: videoThumbnailRows } })
);

// An album is looked up again an hour after it loaded, and a minute after a lookup failed. A page
// waits a few seconds for an album it has never loaded, then shows what the post saved.
const ALBUM_TTL = 60 * 60 * 1000;
const ALBUM_RETRY = 60 * 1000;
const ALBUM_TIMEOUT = 3000;

const logger = createLogger({ serviceName: 'graphql' });
const catalogAlbum = batchBy(
  'id',
  async (ids: string[]) => {
    try {
      return await getAlbums(ids, ALBUM_TIMEOUT);
    } catch (error) {
      logger.warn({ err: error }, 'Could not load post albums from Apple Music');
      throw error;
    }
  },
  25
);

/**
 * What Apple Music has for a post's album. Once an album has loaded, a page doesn't wait for it
 * again, and keeps what it has while Apple Music can't be asked. Null without the API's keys.
 */
function loadAlbum({ albumId }: EditorNodeData) {
  if (!albumId || !/^\d+$/.test(albumId) || !hasAppleMusicKeys()) return null;
  return refreshed(`post-album:${albumId}`, { ttlMs: ALBUM_TTL, retryMs: ALBUM_RETRY }, () =>
    catalogAlbum(albumId)
  ).catch(() => null);
}

/**
 * The Apple Music page a post saved for an album. Saving takes any string for it, and readers
 * link to it, so anything that isn't a page on Apple Music is left out.
 */
function albumPage({ url }: EditorNodeData) {
  if (!url || !URL.canParse(url)) return null;
  const { protocol, hostname } = new URL(url);
  return protocol === 'https:' && /(^|\.)music\.apple\.com$/.test(hostname) ? url : null;
}

/** Whether an operation or a fragment selects anything on AlbumNode */
function selectsAlbums(definition: ASTNode) {
  let selects = false;
  const check = ({ typeCondition }: InlineFragmentNode | FragmentDefinitionNode) => {
    if (typeCondition?.name.value !== 'AlbumNode') return undefined;
    selects = true;
    return BREAK;
  };
  visit(definition, { InlineFragment: check, FragmentDefinition: check });
  return selects;
}

// Whether each operation asks for album nodes anywhere, worked out once
const askingForAlbums = new WeakMap<object, boolean>();

function asksForAlbums({ operation, fragments }: GraphQLResolveInfo) {
  let asks = askingForAlbums.get(operation);
  if (asks === undefined) {
    asks = [operation, ...Object.values(fragments)].some(selectsAlbums);
    askingForAlbums.set(operation, asks);
  }
  return asks;
}

/** An album's saved title as the h3 that album titles were written as before album blocks. */
function albumHeading({ artistName, name }: EditorNodeData): EditorNodeData | null {
  if (!artistName || !name) return null;
  const title = {
    type: 'text',
    version: 1,
    text: `${artistName} – ${name}`,
    detail: 0,
    format: 0,
    mode: 'normal',
    style: '',
  };
  const heading = {
    type: 'heading',
    version: 1,
    tag: 'h3',
    direction: null,
    format: 0,
    indent: 0,
    children: [title],
  };
  return heading;
}

/**
 * A block's children as its reader can show them. An app from before album blocks never asks for
 * AlbumNode and would leave one out, so it gets the album's title as a heading instead.
 */
function childrenFor(
  { children }: EditorNodeData,
  _: unknown,
  __: unknown,
  info: GraphQLResolveInfo
) {
  if (!children || asksForAlbums(info)) return children ?? null;
  return children.map((child) => (child?.type === 'album' && albumHeading(child)) || child);
}

// GraphQL selections have a fixed depth. Give readers each part of a list with its parent's
// index so a deeply indented item takes the same query as a top-level one.
function listEntries(list: EditorNodeData): ListEntry[] {
  const entries: ListEntry[] = [];
  function visitChildren(node: EditorNodeData, parentIndex: number | null) {
    for (const child of node.children ?? []) {
      const type = child?.type;
      if (type === 'list' || type === 'listitem') {
        const index =
          entries.push({ parentIndex, type, listType: child.listType, start: child.start }) - 1;
        visitChildren(child, index);
      } else if (type === 'text' || type === 'tab' || type === 'linebreak') {
        entries.push({
          parentIndex,
          type,
          text: child.text,
          format: typeof child.format === 'number' ? child.format : null,
        });
      }
    }
  }
  visitChildren(list, null);
  return entries;
}

/** Preserve the entire Lexical tree for editing, including deeply nested lists. */
async function forEditing(node: EditorNodeData): Promise<object> {
  if (node.type === 'album') {
    const data = await loadAlbum(node);
    // What Apple Music has now. The editor saves its artist, name and page with the post, and
    // shows the ones the post already has when there's nothing newer.
    const album = data && {
      name: data.name,
      artistName: data.artistName,
      url: data.url,
      cover: artworkUrl(data.artwork, 600, 600),
    };
    return { ...node, album };
  }
  if (node.type === 'image') {
    const row = node.imageId ? await loadImage(node.imageId) : null;
    const image = row && {
      id: row.id,
      destination: row.destination,
      fileName: row.fileName,
      crops: row.crops.map(({ fileName, width }) => ({ fileName, width })),
    };
    return { ...node, image };
  }
  if (node.type === 'video') {
    const row = node.videoId ? await loadVideo(node.videoId) : null;
    const video = row && {
      id: row.id,
      dataId: row.dataId,
      title: row.title,
      slug: row.slug,
      thumbnails: row.thumbnails.map(({ url, width, height }) => ({ url, width, height })),
    };
    return { ...node, video };
  }
  return node.children
    ? { ...node, children: await Promise.all(node.children.map(forEditing)) }
    : node;
}

// Some older posts have media nodes saved without an id (videos that had gone, kept as an error
// message). Those load as no media.
const resolvers = {
  EditorState: {
    forEditing: requireAdmin(async ({ root }) =>
      JSON.stringify({ root: root ? await forEditing(root) : null })
    ),
  },
  EditorNode: {
    __resolveType: resolveType(
      {
        album: 'AlbumNode',
        code: 'CodeNode',
        heading: 'HeadingNode',
        image: 'ImageNode',
        linebreak: 'LinebreakNode',
        list: 'ListNode',
        listitem: 'ListItemNode',
        quote: 'QuoteNode',
        // a tab is a TextNode holding "\t"
        tab: 'TextNode',
        text: 'TextNode',
        video: 'VideoNode',
      },
      'ElementNode'
    ),
  },
  ElementNode: { children: childrenFor },
  ListNode: { entries: listEntries },
  AlbumNode: { album: loadAlbum, url: albumPage },
  ImageNode: {
    image(data) {
      if (!data.imageId) {
        return null;
      }
      return loadImage(data.imageId);
    },
  },
  VideoNode: {
    video(data) {
      if (!data.videoId) {
        return null;
      }
      return loadVideo(data.videoId);
    },
  },
} satisfies Resolvers;

export default resolvers;
