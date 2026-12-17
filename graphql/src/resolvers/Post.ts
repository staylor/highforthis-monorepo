import { inList, type Database, type TableRow } from 'remix/data-table';

import { isAdmin } from '#/authorization.ts';
import { batchManyBy } from '#/database/batch.ts';
import db from '#/database/db.ts';
import { anyContaining } from '#/database/search.ts';
import { uniqueSlug } from '#/database/slugs.ts';
import type { Loaded } from '#/database/tables.ts';
import {
  artists,
  newId,
  postArtists,
  postFeaturedMedia,
  postFeaturedMediaUpload,
  postMedia,
  posts,
  postTagArtist,
  postTags,
} from '#/database/tables.ts';
import { extractText } from '#/utils/lexical.ts';
import type { Resolvers } from '#types/graphql.ts';

import { fillAppleMusicLater } from './utils/appleMusicData.ts';
import { parseConnection } from './utils/collection.ts';
import {
  addList,
  parseInput,
  removeRows,
  replaceList,
  resolveJoin,
  updateRow,
} from './utils/helpers.ts';
import { namedRecords } from './utils/named.ts';
import { createPostSchema, updatePostSchema } from './validations.ts';

type Post = TableRow<typeof posts>;

const postIncludes = { featuredMedia: postMedia, artists: postTags };

// Search lists need neither relation. If a query asks for one, load it for the page together.
const loadFeaturedMedia = batchManyBy('postId', (ids: string[]) =>
  db.findMany(postFeaturedMedia, {
    where: inList('postId', ids),
    orderBy: ['position', 'asc'],
    with: { media: postFeaturedMediaUpload },
  })
);
const loadTags = batchManyBy('postId', (ids: string[]) =>
  db.findMany(postArtists, {
    where: inList('postId', ids),
    orderBy: ['position', 'asc'],
    with: { artist: postTagArtist },
  })
);

/** The IDs of the artists a post's tags name, in order, and of the ones added for new names */
async function tagArtists(tx: Database, names: readonly string[] | null | undefined) {
  if (!names?.length) {
    return { ids: [], added: [] };
  }
  const tags = await namedRecords(tx, artists);
  return { ids: await tags.ids(names), added: tags.added };
}

/** A post, with its featured media and artists when its query loaded them */
export type PostSource = Post & {
  featuredMedia?: Loaded<typeof postMedia>;
  artists?: Loaded<typeof postTags>;
};

const resolvers = {
  Post: {
    date(post) {
      return new Date(post.date ?? post.createdAt).getTime();
    },
    updatedAt(post) {
      return new Date(post.updatedAt ?? post.date ?? post.createdAt).getTime();
    },
    featuredMedia(post) {
      return resolveJoin(post.featuredMedia, 'media', () => loadFeaturedMedia(post.id));
    },
    artists(post) {
      return resolveJoin(post.artists, 'artist', () => loadTags(post.id));
    },
  },
  Query: {
    async posts(_, args, { authUser }) {
      const { search, status, ...connectionArgs } = args;
      let query = db.query(posts);
      const userCanSee = isAdmin(authUser);
      if (!userCanSee) {
        query = query.where({ status: 'PUBLISH' });
      } else if (status) {
        query = query.where({ status });
      }
      if (search) {
        query = query.where(anyContaining(search, ['title', 'slug', 'summary', 'contentBody']));
      }
      return parseConnection(
        query,
        query.with(postIncludes).orderBy('date', 'desc').orderBy('id', 'desc'),
        connectionArgs
      );
    },

    async post(_, { id, slug }, { authUser }) {
      let post;
      if (id) {
        post = await db.find(posts, id, { with: postIncludes });
      } else if (slug) {
        post = await db.findOne(posts, { where: { slug }, with: postIncludes });
      }

      if (!post) return null;

      // A draft is as missing as a post that doesn't exist, so its slug can't be found out
      if (post.status !== 'PUBLISH' && !isAdmin(authUser)) {
        return null;
      }

      return post;
    },
  },
  Mutation: {
    async createPost(_, { input }) {
      const {
        featuredMedia,
        artists: inputArtists,
        editorState,
        date,
        ...rest
      } = parseInput(createPostSchema, input);
      const contentBody = editorState ? extractText(editorState) : null;

      const id = newId();
      const newArtists: string[] = [];
      await db.transaction(async (tx) => {
        const slug = await uniqueSlug(tx, posts, rest.title);
        const tags = await tagArtists(tx, inputArtists);
        await tx.create(posts, {
          ...rest,
          id,
          slug,
          contentBody,
          editorState: editorState ?? undefined,
          date: typeof date === 'number' ? new Date(date) : new Date(),
        });
        await addList(tx, postFeaturedMedia, { postId: id }, 'mediaId', featuredMedia ?? []);
        await addList(tx, postArtists, { postId: id }, 'artistId', tags.ids);
        newArtists.push(...tags.added);
      });
      fillAppleMusicLater(newArtists);
      return db.find(posts, id, { with: postIncludes });
    },

    async updatePost(_, { id, input }) {
      const {
        featuredMedia,
        artists: inputArtists,
        editorState,
        date,
        ...data
      } = parseInput(updatePostSchema, input);
      const values: Partial<Post> = { ...data };
      // Every post has a date, so one left out or sent as null keeps the saved one
      if (typeof date === 'number') {
        values.date = new Date(date);
      }
      if (editorState) {
        values.editorState = editorState;
        values.contentBody = extractText(editorState);
      }

      // Tags left out keep the ones the post has, as featured media left out do. The admin's form
      // sends an empty list once every tag is removed.
      const newArtists: string[] = [];
      const post = await updateRow(() =>
        db.transaction(async (tx) => {
          if (featuredMedia !== undefined) {
            await replaceList(
              tx,
              postFeaturedMedia,
              { postId: id },
              'mediaId',
              featuredMedia ?? []
            );
          }
          if (inputArtists !== undefined) {
            const tags = await tagArtists(tx, inputArtists);
            await replaceList(tx, postArtists, { postId: id }, 'artistId', tags.ids);
            newArtists.push(...tags.added);
          }
          return tx.update(posts, id, values, { with: postIncludes });
        })
      );
      fillAppleMusicLater(newArtists);
      return post;
    },

    async removePost(_, { ids }) {
      return removeRows(posts, ids);
    },
  },
} satisfies Resolvers;

export default resolvers;
