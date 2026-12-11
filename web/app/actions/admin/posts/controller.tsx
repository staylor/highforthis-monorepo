import { css } from 'remix/component';
import { createController } from 'remix/router';

import { clockAt } from '@highforthis/shared/time';

import { mediaField } from '#/actions/admin/media/field.tsx';
import {
  formActions,
  listAction,
  renderAddPage,
  renderAdminNotFound,
  renderEditPage,
  renderListPage,
  type AdminEditContext,
  type AdminPageContext,
} from '#/actions/admin/render-page.tsx';
import { dateTime } from '#/lib/admin/date-time.ts';
import type { SaveFailure } from '#/lib/admin/forms.ts';
import { getAdminT, type TFunction } from '#/lib/i18n.ts';
import { requireAdmin, sameOrigin } from '#/middleware/admin.ts';
import { routes } from '#/routes.ts';
import type { PostEditQuery, PostsAdminQuery } from '#/types/graphql.ts';
import { FormField, type Field } from '#/ui/admin/form.tsx';
import { TitleCell } from '#/ui/admin/list-table.tsx';
import { PostEditor } from '#/ui/admin/public/editor/post-editor.tsx';
import { HeadingField } from '#/ui/admin/public/heading-field.tsx';
import { button, input } from '#/ui/admin/public/styles.ts';
import { TagsInput } from '#/ui/admin/public/tags-input.tsx';
import { merge, sm, text } from '#/ui/public/styles.ts';

import { createPost, deletePosts, loadPost, loadPosts, updatePost } from './data.ts';

// Each form route has its own controller, since controller middleware doesn't apply to nested
// route maps.

const posts = routes.admin.posts;

type PostRow = NonNullable<PostsAdminQuery['posts']>['edges'][number]['node'];
type Post = NonNullable<PostEditQuery['post']>;
// What a save that failed submitted, which the form shows in place of what's saved
type Values = SaveFailure['values'];

function bodyFields(t: TFunction, post?: Post, values?: Values): Field[] {
  return [
    {
      label: '',
      prop: 'title',
      type: 'custom',
      render: () => (
        <HeadingField
          name="title"
          value={values?.title ?? post?.title ?? ''}
          placeholder={t('posts.addTitle')}
        />
      ),
    },
    {
      label: '',
      prop: 'editorState',
      type: 'custom',
      render: () => (
        <PostEditor
          editorState={values?.editorState || post?.editorState?.forEditing || ''}
          labels={{
            placeholder: t('editor.placeholder'),
            formatting: t('editor.formatting'),
            formats: {
              bold: t('editor.formats.bold'),
              italic: t('editor.formats.italic'),
              underline: t('editor.formats.underline'),
              strikethrough: t('editor.formats.strikethrough'),
              superscript: t('editor.formats.superscript'),
              subscript: t('editor.formats.subscript'),
              code: t('editor.formats.code'),
            },
            blockTypes: t('editor.blockTypes'),
            blocks: {
              h2: t('editor.blocks.h2'),
              h3: t('editor.blocks.h3'),
              'atomic-image': t('editor.blocks.atomic-image'),
              video: t('editor.blocks.video'),
              blockquote: t('editor.blocks.blockquote'),
              bullet: t('editor.blocks.bullet'),
              number: t('editor.blocks.number'),
              code: t('editor.blocks.code'),
            },
            albumSearch: {
              album: t('editor.album'),
              search: t('media.albumCovers.search'),
              empty: t('media.albumCovers.empty'),
              failed: t('editor.albumSearchFailed'),
              loading: t('admin.loading'),
            },
            media: t('media.heading'),
            videos: t('videos.heading'),
            close: t('admin.close'),
            loading: t('admin.loading'),
          }}
        />
      ),
    },
  ];
}

function info(t: TFunction, post?: Post, values?: Values) {
  const submitted = values?.date ? Number(values.date) : (post?.date ?? null);
  const date =
    typeof submitted === 'number' && Number.isFinite(new Date(submitted).getTime())
      ? submitted
      : null;
  const fields: Field[] = [
    {
      label: t('posts.publishDate'),
      prop: 'date',
      type: 'custom',
      render: () => (
        <>
          <input type="hidden" name="date" value={typeof date !== 'number' ? '' : String(date)} />
          <input
            type="datetime-local"
            id="field-date"
            name="dateLocal"
            value={
              values?.dateLocal ??
              (typeof date !== 'number' ? '' : clockAt(date).toString({ smallestUnit: 'minute' }))
            }
            aria-describedby="date-hint"
            mix={css(merge(input, { width: '100%', [sm]: { width: 'auto' } }))}
          />
          <span
            id="date-hint"
            mix={css({ marginLeft: '0.5rem', ...text.sm, color: 'var(--neutral-600)' })}
          >
            {t('admin.newYorkTime')}
          </span>
        </>
      ),
    },
    {
      label: t('posts.status.label'),
      prop: 'status',
      type: 'select',
      choices: [
        { label: t('posts.status.publish'), value: 'PUBLISH' },
        { label: t('posts.status.draft'), value: 'DRAFT' },
      ],
    },
  ];
  return (
    <>
      {post?.slug && (
        <a
          href={routes.post.href({ slug: post.slug })}
          target="_blank"
          rel="noreferrer"
          mix={css(merge(button(), { marginBlock: '1rem' }))}
        >
          {t('posts.view')}
        </a>
      )}
      {fields.map((field) => (
        <FormField field={field} data={post} values={values} />
      ))}
    </>
  );
}

function meta(t: TFunction, post?: Post, values?: Values) {
  // The tags as submitted: one is a string, several are a list, and none isn't there
  const savedTags = (post?.artists ?? []).flatMap((artist) =>
    artist ? [{ label: artist.name, value: 'slug:' + artist.slug }] : []
  );
  const tags = values
    ? [values.artists ?? []]
        .flat()
        .map(
          (value: string) => savedTags.find((tag) => tag.value === value) ?? { label: value, value }
        )
    : savedTags;
  const fields: Field[] = [
    mediaField({
      label: t('posts.featuredMedia'),
      prop: 'featuredMedia',
      media: post?.featuredMedia,
      buttonText: t('entity.setFeaturedMedia'),
    }),
    { label: t('posts.summary'), prop: 'summary', type: 'textarea' },
    {
      label: t('posts.artists'),
      prop: 'artists',
      type: 'custom',
      group: true,
      render: () => (
        <TagsInput
          name="artists"
          tags={tags}
          placeholder={t('tags.placeholder')}
          removeLabel={t('tags.remove', { tag: '{{tag}}' })}
        />
      ),
    },
  ];
  return fields.map((field) => <FormField field={field} data={post} values={values} />);
}

function addPage(context: AdminPageContext, failure?: SaveFailure) {
  const t = getAdminT();
  const values = failure?.values;
  return renderAddPage(context, 'posts', {
    fields: bodyFields(t, undefined, values),
    failure,
    info: info(t, undefined, values),
    meta: meta(t, undefined, values),
  });
}

async function editPage(context: AdminEditContext, failure?: SaveFailure) {
  const t = getAdminT();
  const { post } = await loadPost({ gql: context.admin.gql, id: context.params.id });
  if (!post) {
    return renderAdminNotFound(context);
  }
  const values = failure?.values;
  return renderEditPage(context, 'posts', {
    fields: bodyFields(t, post, values),
    data: post,
    failure,
    info: info(t, post, values),
    meta: meta(t, post, values),
  });
}

export const postsList = createController(posts.list, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: {
    async index(context) {
      const t = getAdminT();
      const { posts: connection } = await loadPosts({
        gql: context.admin.gql,
        searchParams: context.url.searchParams,
      });
      const columns = [
        {
          label: t('posts.title'),
          render: (post: PostRow) => {
            const draft = post.status === 'DRAFT' ? ` - ${t('posts.status.draft')}` : '';
            return (
              <TitleCell
                href={posts.edit.index.href({ id: post.id })}
                title={`${post.title}${draft}`}
                viewHref={routes.post.href({ slug: post.slug })}
                id={post.id}
              />
            );
          },
        },
        { label: t('posts.slug'), render: (post: PostRow) => post.slug },
        {
          label: t('posts.date'),
          render: (post: PostRow) => typeof post.date === 'number' && dateTime(post.date),
        },
      ];

      return renderListPage(context, 'posts', { connection, columns });
    },

    action: listAction(deletePosts),
  },
});

export const postsAdd = createController(posts.add, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: formActions(addPage, createPost),
});

export const postsEdit = createController(posts.edit, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: formActions(editPage, updatePost),
});
