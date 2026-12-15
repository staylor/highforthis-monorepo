import { ApolloServer } from '@apollo/server';
import { inList } from 'remix/data-table';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { getAlbums, hasAppleMusicKeys } from '#/appleMusic.ts';
import type { AppContext, UserWithRoles } from '#/context.ts';
import {
  mediaDetails,
  mediaUploads,
  postArtists,
  postMedia,
  posts,
  postTags,
  videos,
  videoThumbnailRows,
} from '#/database/tables.ts';
import resolvers from '#/resolvers/index.ts';
import typeDefs from '#/schema/index.ts';

import postResolvers from '../Post.ts';

const { db, postsQuery } = vi.hoisted(() => ({
  db: {
    createMany: vi.fn(),
    deleteMany: vi.fn(),
    findMany: vi.fn(),
    query: vi.fn(),
    transaction: vi.fn(),
    update: vi.fn(),
  },
  postsQuery: {
    all: vi.fn(),
    count: vi.fn(),
    limit: vi.fn(),
    offset: vi.fn(),
    orderBy: vi.fn(),
    where: vi.fn(),
    with: vi.fn(),
  },
}));

vi.mock('#/appleMusic.ts', { spy: true });
vi.mock('#/database/db.ts', () => ({ default: db }));

const crops = (id: string) => [{ fileName: `${id}-640.jpg`, width: 640, height: 480, fileSize: 1 }];

// An image as its query loads it, with its crops
const image = (id: string) => ({
  id,
  type: 'image',
  destination: '2024/01',
  fileName: id + '.jpg',
  crops: crops(id),
});

// What the artwork on the home page and /posts asks for
const artworkQuery = /* GraphQL */ `
  {
    posts(first: 50, status: PUBLISH) {
      edges {
        node {
          editorState {
            root {
              children {
                ... on ImageNode {
                  image {
                    id
                    crops {
                      fileName
                      width
                    }
                  }
                }
              }
            }
          }
          featuredMedia {
            id
            ... on ImageUpload {
              crops {
                fileName
                width
              }
            }
          }
        }
      }
    }
  }
`;

describe('posts', () => {
  let server: ApolloServer<AppContext>;

  beforeAll(async () => {
    server = new ApolloServer<AppContext>({ typeDefs, resolvers });
    await server.start();
  });

  beforeEach(() => {
    vi.resetAllMocks();
    for (const step of [
      postsQuery.limit,
      postsQuery.offset,
      postsQuery.orderBy,
      postsQuery.where,
      postsQuery.with,
    ]) {
      step.mockReturnValue(postsQuery);
    }
    db.query.mockReturnValue(postsQuery);
    postsQuery.count.mockResolvedValue(1);
    postsQuery.all.mockImplementation(async () => {
      return [
        {
          id: 'post-1',
          editorState: {
            root: {
              type: 'root',
              children: [
                { type: 'image', imageId: 'body-1' },
                { type: 'paragraph', children: [] },
                { type: 'image', imageId: 'body-2' },
              ],
            },
          },
          featuredMedia: [{ media: image('featured') }],
        },
      ];
    });
    db.findMany.mockImplementation(async (table, { where }) =>
      table === mediaUploads ? where.value.map(image) : []
    );
  });

  afterAll(() => server.stop());

  it('opens the complete nested list and its embedded media in the admin editor', async () => {
    const nest = (leaf: object) => ({
      type: 'list',
      listType: 'number',
      start: 3,
      children: [{ type: 'listitem', value: 3, children: [leaf] }],
    });
    const tree = (leaf: object) => ({ root: { type: 'root', children: [nest(nest(nest(leaf)))] } });
    const query = '{ posts(first: 1) { edges { node { editorState { forEditing } } } } }';
    const media = { type: 'image', imageId: 'body-1', size: 'FEATURE' };
    postsQuery.all.mockResolvedValue([{ editorState: tree(media) }]);
    type Result = { posts: { edges: { node: { editorState: { forEditing: string } } }[] } };
    const response = await server.executeOperation<Result>(
      { query },
      {
        contextValue: { authUser: { roles: [{ name: 'admin' }] } as UserWithRoles },
      }
    );
    if (response.body.kind !== 'single') throw new Error('Expected a single result');
    expect(response.body.singleResult.errors).toBeUndefined();
    const state = response.body.singleResult.data!.posts.edges[0]!.node.editorState;
    expect(JSON.parse(state.forEditing)).toEqual(
      tree({
        ...media,
        image: {
          id: 'body-1',
          destination: '2024/01',
          fileName: 'body-1.jpg',
          crops: [{ fileName: 'body-1-640.jpg', width: 640 }],
        },
      })
    );
    const guest = await server.executeOperation({ query }, { contextValue: {} });
    if (guest.body.kind !== 'single') throw new Error('Expected a single result');
    expect(guest.body.singleResult.errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');
  });

  it('hydrates repeated album references together and keeps a missing ID editable', async () => {
    const refs = ['101', '202', '101'].map((albumId) => ({ type: 'album', version: 1, albumId }));
    postsQuery.all.mockResolvedValue([{ editorState: { root: { children: refs } } }]);
    const album = {
      id: '101',
      name: 'Record',
      artistName: 'Artist',
      url: 'https://music.apple.com/us/album/101',
      releaseDate: null,
      artwork: { width: 1000, height: 1000, url: 'https://art.example/{w}x{h}.jpg' },
    };
    vi.mocked(hasAppleMusicKeys).mockReturnValue(true);
    vi.mocked(getAlbums).mockResolvedValue([album]);
    const result = await server.executeOperation<{
      posts: {
        edges: { node: { editorState: { forEditing: string; root: { children: unknown[] } } } }[];
      };
    }>(
      {
        query: `{ posts(first: 1) { edges { node { editorState { forEditing root { children { ... on AlbumNode { albumId album { name url cover(size: 640) } } } } } } } } }`,
      },
      { contextValue: { authUser: { roles: [{ name: 'admin' }] } as UserWithRoles } }
    );
    if (result.body.kind !== 'single') throw new Error('Expected a single result');
    expect(result.body.singleResult.errors).toBeUndefined();
    const state = result.body.singleResult.data!.posts.edges[0]!.node.editorState;
    expect(getAlbums).toHaveBeenCalledExactlyOnceWith(['101', '202'], 3000);
    expect(state.root.children).toEqual(
      refs.map(({ albumId }) => ({
        albumId,
        album:
          albumId === album.id
            ? { name: album.name, url: album.url, cover: 'https://art.example/640x640.jpg' }
            : null,
      }))
    );
    expect(JSON.parse(state.forEditing).root.children).toEqual(
      refs.map((ref) => ({
        ...ref,
        album:
          ref.albumId === album.id
            ? {
                name: album.name,
                artistName: album.artistName,
                url: album.url,
                cover: 'https://art.example/600x600.jpg',
              }
            : null,
      }))
    );
  });

  type Children = {
    posts: { edges: { node: { editorState: { root: { children: object[] } } } }[] };
  };

  /** The blocks a query of a post's `children` gets, for a post that has these. */
  async function children(blocks: object[], selection: string) {
    postsQuery.all.mockResolvedValue([{ editorState: { root: { children: blocks } } }]);
    const result = await server.executeOperation<Children>(
      {
        query: `{ posts(first: 1) { edges { node { editorState { root { children { ${selection} } } } } } } }`,
      },
      { contextValue: {} }
    );
    if (result.body.kind !== 'single') throw new Error('Expected a single result');
    expect(result.body.singleResult.errors).toBeUndefined();
    return result.body.singleResult.data!.posts.edges[0]!.node.editorState.root.children;
  }

  it('returns each list descendant and its parent at every indentation level', async () => {
    const list = (child: object) => ({
      type: 'list',
      listType: 'number',
      start: 3,
      children: [{ type: 'listitem', children: [child] }],
    });
    const blocks = [list(list(list({ type: 'text', text: 'Encore', format: 1 })))];
    const selected = await children(
      blocks,
      '... on ListNode { entries { type parentIndex listType start text format } }'
    );
    const empty = { listType: null, start: null, text: null, format: null };
    expect(selected).toEqual([
      {
        entries: [
          { ...empty, type: 'listitem', parentIndex: null },
          { ...empty, type: 'list', listType: 'number', start: 3, parentIndex: 0 },
          { ...empty, type: 'listitem', parentIndex: 1 },
          { ...empty, type: 'list', listType: 'number', start: 3, parentIndex: 2 },
          { ...empty, type: 'listitem', parentIndex: 3 },
          { ...empty, type: 'text', text: 'Encore', format: 1, parentIndex: 4 },
        ],
      },
    ]);
  });

  describe('a post’s albums', () => {
    const record = (id: string, name = 'Record') => ({
      id,
      name,
      artistName: 'Artist',
      url: `https://music.apple.com/us/album/${id}`,
      releaseDate: null,
      artwork: { width: 1000, height: 1000, url: 'https://art.example/{w}x{h}.jpg' },
    });

    it('keep what Apple Music said while it can’t be asked again', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        const blocks = [{ type: 'album', version: 1, albumId: '303' }];
        const selection = '... on AlbumNode { album { name } }';
        vi.mocked(hasAppleMusicKeys).mockReturnValue(true);
        vi.mocked(getAlbums).mockResolvedValueOnce([record('303')]);
        await children(blocks, selection);

        vi.setSystemTime(Date.now() + 61 * 60 * 1000);
        vi.mocked(getAlbums).mockRejectedValue(new Error('Apple Music returned HTTP 503.'));

        await expect(children(blocks, selection)).resolves.toEqual([{ album: { name: 'Record' } }]);
        // the reload starts once the answer has gone out
        await new Promise((resolve) => setImmediate(resolve));
        await expect(children(blocks, selection)).resolves.toEqual([{ album: { name: 'Record' } }]);
        await new Promise((resolve) => setImmediate(resolve));
        // once when the album was due a reload, and not again a moment later
        expect(getAlbums).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it('aren’t looked up without Apple Music’s keys', async () => {
      vi.mocked(hasAppleMusicKeys).mockReturnValue(false);
      const saved = {
        type: 'album',
        version: 1,
        albumId: '404',
        artistName: 'Artist',
        name: 'Kept',
      };

      await expect(
        children([saved], '... on AlbumNode { artistName name album { name } }')
      ).resolves.toEqual([{ artistName: 'Artist', name: 'Kept', album: null }]);
      expect(getAlbums).not.toHaveBeenCalled();
    });

    it('link only to a saved page that is on Apple Music', async () => {
      vi.mocked(hasAppleMusicKeys).mockReturnValue(false);
      const page = 'https://music.apple.com/us/album/record/707';
      const elsewhere = [
        'data:text/html,record',
        'http://music.apple.com/us/album/record/707',
        'https://music.apple.com.example/us/album/record/707',
        'not a link',
      ];
      const saved = (url: string) => ({ type: 'album', version: 1, albumId: '707', url });

      await expect(
        children([page, ...elsewhere].map(saved), '... on AlbumNode { url }')
      ).resolves.toEqual([{ url: page }, ...elsewhere.map(() => ({ url: null }))]);
    });

    it('reach a reader from before album blocks as headings with their saved titles', async () => {
      vi.mocked(hasAppleMusicKeys).mockReturnValue(false);
      const blocks = [
        { type: 'album', version: 1, albumId: '505', artistName: 'Artist', name: 'Record' },
        // saved before albums kept their titles
        { type: 'album', version: 1, albumId: '606' },
      ];

      // what the app asked for before album blocks
      const before = `
        __typename
        ... on ElementNodeType {
          type
          children { ... on LinebreakNode { type } ... on TextNode { format text } }
        }
        ... on HeadingNode { tag }
      `;

      await expect(children(blocks, before)).resolves.toEqual([
        {
          __typename: 'HeadingNode',
          type: 'heading',
          tag: 'h3',
          children: [{ format: 0, text: 'Artist – Record' }],
        },
        { __typename: 'AlbumNode' },
      ]);
      await expect(
        children(blocks, '__typename ... on AlbumNode { albumId name }')
      ).resolves.toEqual([
        { __typename: 'AlbumNode', albumId: '505', name: 'Record' },
        { __typename: 'AlbumNode', albumId: '606', name: null },
      ]);
    });
  });

  it('loads thumbnails for all embedded videos together', async () => {
    const videoIds = ['v1', 'v2', 'v1'];
    const thumbnails = (id: string) => [{ url: `${id}.jpg` }];
    postsQuery.all.mockResolvedValue([
      {
        editorState: {
          root: { children: videoIds.map((videoId) => ({ type: 'video', videoId })) },
        },
      },
    ]);
    db.findMany.mockImplementation(async (table, { where, with: include }) =>
      table === videos
        ? where.value.map((id: string) => ({
            id,
            thumbnails: include?.thumbnails && thumbnails(id),
          }))
        : thumbnails(where.videoId)
    );
    const response = await server.executeOperation(
      {
        query: /* GraphQL */ `
          {
            posts(first: 1) {
              edges {
                node {
                  editorState {
                    root {
                      children {
                        ... on VideoNode {
                          video {
                            id
                            thumbnails {
                              url
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        `,
      },
      { contextValue: {} }
    );

    if (response.body.kind !== 'single') throw new Error('Expected a single result');
    expect(response.body.singleResult.errors).toBeUndefined();
    expect(response.body.singleResult.data).toEqual({
      posts: {
        edges: [
          {
            node: {
              editorState: {
                root: {
                  children: videoIds.map((id) => ({ video: { id, thumbnails: thumbnails(id) } })),
                },
              },
            },
          },
        ],
      },
    });
    expect(db.findMany).toHaveBeenCalledExactlyOnceWith(videos, {
      where: inList('id', ['v1', 'v2']),
      with: { thumbnails: videoThumbnailRows },
    });
  });

  it("loads the artwork's crops with the images, not with a query per image", async () => {
    const response = await server.executeOperation({ query: artworkQuery }, { contextValue: {} });

    if (response.body.kind !== 'single') throw new Error('Expected a single result');
    expect(response.body.singleResult.errors).toBeUndefined();
    expect(response.body.singleResult.data).toEqual({
      posts: {
        edges: [
          {
            node: {
              editorState: {
                root: {
                  children: [
                    {
                      image: { id: 'body-1', crops: [{ fileName: 'body-1-640.jpg', width: 640 }] },
                    },
                    {},
                    {
                      image: { id: 'body-2', crops: [{ fileName: 'body-2-640.jpg', width: 640 }] },
                    },
                  ],
                },
              },
              featuredMedia: [
                { id: 'featured', crops: [{ fileName: 'featured-640.jpg', width: 640 }] },
              ],
            },
          },
        ],
      },
    });
    // The post's images in one query, with their crops, and the featured media's with the post
    expect(db.findMany).toHaveBeenCalledExactlyOnceWith(mediaUploads, {
      where: inList('id', ['body-1', 'body-2']),
      with: { crops: mediaDetails.crops },
    });
    expect(postsQuery.with).toHaveBeenCalledWith({ featuredMedia: postMedia, artists: postTags });
  });
});

describe('updatePost', () => {
  const { updatePost } = postResolvers.Mutation;

  beforeEach(() => {
    vi.resetAllMocks();
    db.transaction.mockImplementation(async (save) => save(db));
    db.update.mockResolvedValue({ id: 'post-1' });
  });

  it('saves a new date', async () => {
    await updatePost({}, { id: 'post-1', input: { date: Date.UTC(2026, 10, 21) } });

    expect(db.update).toHaveBeenLastCalledWith(
      posts,
      'post-1',
      { date: new Date('2026-11-21T00:00:00Z') },
      expect.anything()
    );
  });

  // The column is NOT NULL, since every post has a date
  it('keeps the saved date when the date is sent as null', async () => {
    await updatePost({}, { id: 'post-1', input: { date: null, title: 'Renamed' } });

    expect(db.update).toHaveBeenLastCalledWith(
      posts,
      'post-1',
      { title: 'Renamed' },
      expect.anything()
    );
  });

  // Leaving them out deleted them, so saving only a post's status took its artists away
  it('keeps the artists when the update leaves them out', async () => {
    await updatePost({}, { id: 'post-1', input: { status: 'DRAFT' as never } });

    expect(db.deleteMany).not.toHaveBeenCalled();
  });

  it('clears the artists when sent none', async () => {
    await updatePost({}, { id: 'post-1', input: { artists: [] } });

    expect(db.deleteMany).toHaveBeenCalledExactlyOnceWith(postArtists, {
      where: { postId: 'post-1' },
    });
    expect(db.createMany).not.toHaveBeenCalled();
  });
});

describe('Post timestamps', () => {
  it('resolves updatedAt from updatedAt, falling back to date or createdAt', () => {
    const createdAt = new Date('2025-01-01T00:00:00Z');
    const date = new Date('2025-02-01T00:00:00Z');
    const updatedAt = new Date('2025-03-01T12:30:00Z');

    expect(postResolvers.Post.updatedAt({ updatedAt, date, createdAt } as never)).toBe(
      updatedAt.getTime()
    );
    expect(postResolvers.Post.updatedAt({ date, createdAt } as never)).toBe(date.getTime());
  });
});
