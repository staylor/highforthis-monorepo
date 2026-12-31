import { css } from 'remix/component';

import { SITE_TIME_ZONE } from '@highforthis/shared/time';

import {
  backTo,
  formActions,
  listAction,
  renderAdminNotFound,
  renderEditPage,
  renderListPage,
  type AdminEditContext,
} from '#/actions/admin/render-page.tsx';
import type { SaveFailure } from '#/lib/admin/forms.ts';
import { getAdminT, type TFunction } from '#/lib/i18n.ts';
import { adminController } from '#/middleware/admin.ts';
import { routes } from '#/routes.ts';
import type { VideoEditQuery, VideosAdminQuery } from '#/types/graphql.ts';
import type { Field } from '#/ui/admin/form.tsx';
import { ListFilter, TitleCell } from '#/ui/admin/list-table.tsx';
import { Message } from '#/ui/admin/message.tsx';
import { ImportButton } from '#/ui/admin/public/import-button.tsx';

import { deleteVideos, importVideos, loadVideo, loadVideos, updateVideo } from './data.ts';

// The videos come from YouTube, so there's a list and an edit page but no add page. The list has a
// button that imports them now, rather than at the next scheduled import.

const videos = routes.admin.videos;

type VideoRow = NonNullable<VideosAdminQuery['videos']>['edges'][number]['node'];
type Video = NonNullable<VideoEditQuery['video']>;

const publishedFormatter = new Intl.DateTimeFormat('en-US', { timeZone: SITE_TIME_ZONE });
const publishedDate = (timestamp: number) => publishedFormatter.format(timestamp);

function videoFields(t: TFunction, video: Video): Field[] {
  // A video added outside YouTube's import has no thumbnails yet
  const thumbnail = video.thumbnails.find((thumb) => thumb.width === 480);
  return [
    ...(thumbnail
      ? [
          {
            label: '',
            prop: 'thumbnail',
            type: 'custom' as const,
            render: () => (
              <figure mix={css({ maxWidth: '100%', overflow: 'hidden' })}>
                <img
                  mix={css({ position: 'relative', zIndex: 10 })}
                  src={thumbnail.url}
                  alt={video.title}
                />
              </figure>
            ),
          },
        ]
      : []),
    { label: t('videos.title'), prop: 'title', required: true },
    { label: t('videos.slug'), prop: 'slug', required: true },
    { label: t('videos.type'), prop: 'dataType' },
    {
      label: t('videos.playlist'),
      prop: 'dataPlaylistId',
      type: 'custom',
      group: true,
      render: () => (
        <a
          mix={css({ textDecoration: 'underline' })}
          href={`https://www.youtube.com/playlist?list=${encodeURIComponent(video.dataPlaylistId)}`}
        >
          {t('videos.viewPlaylist', { year: video.year })}
        </a>
      ),
    },
  ];
}

const remove = listAction(deleteVideos);

export const videosList = adminController(videos.list, {
  async index(context) {
    const t = getAdminT();
    const { videos: connection } = await loadVideos({
      gql: context.admin.gql,
      searchParams: context.url.searchParams,
    });
    const columns = [
      {
        label: t('videos.title'),
        render: (video: VideoRow) => (
          <TitleCell
            href={videos.edit.index.href({ id: video.id })}
            title={video.title}
            viewHref={routes.video.href({ slug: video.slug })}
            id={video.id}
          />
        ),
      },
      { label: t('videos.slug'), render: (video: VideoRow) => video.slug },
      { label: t('videos.year'), render: (video: VideoRow) => video.year },
      {
        label: t('videos.date'),
        render: (video: VideoRow) => (
          <>
            {t('videos.published')}
            <br />
            {publishedDate(video.publishedAt)}
          </>
        ),
      },
    ];
    const years = (connection?.years ?? []).map((year) => ({
      label: String(year),
      value: String(year),
    }));

    return renderListPage(context, 'videos', {
      connection,
      columns,
      links: (
        <ImportButton label={t('videos.import.button')} importing={t('videos.import.importing')} />
      ),
      messages: (
        <>
          <Message param="importFailed" text={t('videos.import.failed')} />
          <Message param="imported" text={t('videos.import.done')} />
          <Message param="added" text={(count) => t('videos.import.added', { count })} />
          <Message param="removed" text={(count) => t('videos.import.removed', { count })} />
        </>
      ),
      filters: <ListFilter name="year" placeholder={t('videos.selectYear')} choices={years} />,
    });
  },

  async action(context) {
    const formData = await context.request.clone().formData();
    if (formData.get('intent') === 'import') {
      return backTo(await importVideos({ gql: context.admin.gql, url: context.url }));
    }
    return remove(context);
  },
});

async function editPage(context: AdminEditContext, failure?: SaveFailure) {
  const { video } = await loadVideo({ gql: context.admin.gql, id: context.params.id });
  if (!video) {
    return renderAdminNotFound(context);
  }
  return renderEditPage(context, 'videos', {
    fields: videoFields(getAdminT(), video),
    data: video,
    failure,
  });
}

export const videosEdit = adminController(videos.edit, formActions(editPage, updateVideo));
