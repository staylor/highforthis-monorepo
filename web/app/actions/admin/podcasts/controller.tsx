import { createController } from 'remix/router';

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
import type { SaveFailure } from '#/lib/admin/forms.ts';
import { getAdminT, type TFunction } from '#/lib/i18n.ts';
import { requireAdmin, sameOrigin } from '#/middleware/admin.ts';
import { routes } from '#/routes.ts';
import type { PodcastEditQuery, PodcastsAdminQuery } from '#/types/graphql.ts';
import type { Field } from '#/ui/admin/form.tsx';
import { TitleCell } from '#/ui/admin/list-table.tsx';

import { createPodcast, deletePodcasts, loadPodcast, loadPodcasts, updatePodcast } from './data.ts';

// Each form route has its own controller, since controller middleware doesn't apply to nested
// route maps.

const podcasts = routes.admin.podcasts;

type PodcastRow = NonNullable<PodcastsAdminQuery['podcasts']>['edges'][number]['node'];
type Podcast = NonNullable<PodcastEditQuery['podcast']>;

function podcastFields(t: TFunction, podcast?: Podcast): Field[] {
  return [
    { label: t('podcasts.title'), prop: 'title', required: true },
    { label: t('podcasts.description'), prop: 'description', type: 'textarea' },
    mediaField({
      label: t('podcasts.image'),
      prop: 'image',
      media: podcast?.image,
      buttonText: t('podcasts.setImage'),
    }),
    mediaField({
      label: t('podcasts.audio'),
      prop: 'audio',
      type: 'audio',
      media: podcast?.audio,
      buttonText: t('podcasts.setAudio'),
    }),
  ];
}

export const podcastsList = createController(podcasts.list, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: {
    async index(context) {
      const t = getAdminT();
      const { podcasts: connection } = await loadPodcasts({
        gql: context.admin.gql,
        searchParams: context.url.searchParams,
      });
      const columns = [
        {
          label: t('podcasts.title'),
          render: (podcast: PodcastRow) => (
            <TitleCell
              href={podcasts.edit.index.href({ id: podcast.id })}
              title={podcast.title}
              viewHref={routes.podcast.show.href({ id: podcast.id })}
              id={podcast.id}
            />
          ),
        },
      ];

      return renderListPage(context, 'podcasts', { connection, columns });
    },

    action: listAction(deletePodcasts),
  },
});

function addPage(context: AdminPageContext, failure?: SaveFailure) {
  return renderAddPage(context, 'podcasts', { fields: podcastFields(getAdminT()), failure });
}

export const podcastsAdd = createController(podcasts.add, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: formActions(addPage, createPodcast),
});

async function editPage(context: AdminEditContext, failure?: SaveFailure) {
  const { podcast } = await loadPodcast({ gql: context.admin.gql, id: context.params.id });
  if (!podcast) {
    return renderAdminNotFound(context);
  }
  return renderEditPage(context, 'podcasts', {
    fields: podcastFields(getAdminT(), podcast),
    data: podcast,
    failure,
  });
}

export const podcastsEdit = createController(podcasts.edit, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: formActions(editPage, updatePodcast),
});
