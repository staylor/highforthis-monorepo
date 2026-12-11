import { css, unsafeHTML } from 'remix/component';
import { createAction, createController } from 'remix/router';

import {
  formActions,
  listAction,
  renderAdminNotFound,
  renderAdminPage,
  renderEditPage,
  renderListPage,
  type AdminEditContext,
} from '#/actions/admin/render-page.tsx';
import type { SaveFailure } from '#/lib/admin/forms.ts';
import { getAdminT, type TFunction } from '#/lib/i18n.ts';
import { requireAdmin, sameOrigin } from '#/middleware/admin.ts';
import { routes } from '#/routes.ts';
import type { MediaAdminQuery, UploadsAdminQuery } from '#/types/graphql.ts';
import type { Field } from '#/ui/admin/form.tsx';
import { ListFilter, Thumbnail, TitleCell } from '#/ui/admin/list-table.tsx';
import { Message } from '#/ui/admin/message.tsx';
import { Heading } from '#/ui/admin/page.tsx';
import { MediaUploader } from '#/ui/admin/public/media-uploader.tsx';
import { input, pinkLink } from '#/ui/admin/public/styles.ts';
import { uploadUrl } from '#/ui/public/media.ts';
import { merge, text } from '#/ui/public/styles.ts';

import { deleteMedia, loadMedia, loadMediaList, updateMedia } from './data.ts';

const previewImage = css({ marginBlock: '0.625rem' });
const player = css({ marginBlock: '0.625rem 1.25rem' });

// The media list, upload and edit pages. Each route has its own controller, since controller
// middleware doesn't apply to nested route maps. The album covers page is in album-covers.tsx, and
// the pickers' JSON in picker.ts.

const media = routes.admin.media;

type UploadRow = NonNullable<UploadsAdminQuery['uploads']>['edges'][number]['node'];
type Media = NonNullable<MediaAdminQuery['media']>;

interface Crop {
  fileName: string;
  width: number;
  height?: number | null;
  fileSize?: number;
}

function formatFileSize(bytes: number) {
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let unit = 0;
  while (size >= 1000 && unit < units.length - 1) {
    size /= 1000;
    unit += 1;
  }
  return `${unit === 0 ? size : Number(size.toFixed(2))} ${units[unit]}`;
}

/** An upload's crops, or an audio file's images, smallest first. */
function cropsOf(upload: { crops?: (Crop | null)[] | null; images?: (Crop | null)[] | null }) {
  const crops = [...(upload.crops ?? upload.images ?? [])].filter((crop): crop is Crop =>
    Boolean(crop)
  );
  return crops.sort((a, b) => a.width - b.width);
}

export const mediaList = createController(media.list, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: {
    async index(context) {
      const t = getAdminT();
      const { searchParams } = context.url;
      const { uploads } = await loadMediaList({ gql: context.admin.gql, searchParams });
      const filterHref = (key: string, value: string) =>
        `${media.list.index.href()}?${new URLSearchParams({ [key]: value })}`;
      const columns = [
        {
          styles: { width: '4rem' },
          // A picture's crops, or the pictures that came with an audio file
          render: (upload: UploadRow) => (
            <Thumbnail
              upload={{
                destination: upload.destination,
                crops: 'crops' in upload ? upload.crops : 'images' in upload ? upload.images : null,
              }}
            />
          ),
        },
        {
          label: t('media.title'),
          styles: { width: '60%' },
          render: (upload: UploadRow) => (
            <TitleCell
              href={media.edit.index.href({ id: upload.id })}
              title={upload.title}
              subtitle={upload.originalName}
              id={upload.id}
            />
          ),
        },
        {
          label: t('media.type'),
          render: (upload: UploadRow) => (
            <a href={filterHref('type', upload.type)}>{upload.type}</a>
          ),
        },
        {
          label: t('media.mimeType'),
          render: (upload: UploadRow) => (
            <a href={filterHref('mimeType', upload.mimeType)}>{upload.mimeType}</a>
          ),
        },
      ];
      const filters = (
        <>
          <ListFilter
            name="type"
            placeholder={t('media.selectMediaType')}
            choices={(uploads?.types ?? []).map((type) => ({
              value: type,
              label: type.charAt(0).toUpperCase() + type.slice(1),
            }))}
          />
          <ListFilter
            name="mimeType"
            placeholder={t('media.selectMimeType')}
            choices={(uploads?.mimeTypes ?? []).map((type) => ({ value: type, label: type }))}
          />
        </>
      );

      return renderListPage(context, 'media', {
        messages: (
          <Message param="added" text={(count) => t('media.albumCovers.added', { count })} />
        ),
        connection: uploads,
        columns,
        filters,
      });
    },

    action: listAction(deleteMedia),
  },
});

export const mediaUpload = createAction(media.upload, {
  middleware: [sameOrigin(), requireAdmin()],
  handler(context) {
    const t = getAdminT();
    const label = t('media.upload');
    return renderAdminPage(
      context,
      <>
        <Heading>{label}</Heading>
        <MediaUploader
          editHref={media.edit.index.href({ id: 'ID' }).replace(/ID$/, '{id}')}
          labels={{
            dropFiles: t('media.dropFiles'),
            chooseFiles: t('media.chooseFiles'),
            edit: t('media.edit'),
            failed: t('media.uploadFailed'),
            uploaded: t('media.uploaded', { name: '{name}' }),
          }}
        />
      </>,
      { title: label }
    );
  },
});

function preview(upload: Media) {
  const url = uploadUrl(upload.destination, upload.fileName);
  if (upload.type === 'image' && 'crops' in upload) {
    const crop = upload.crops.find((c) => c.width === 300);
    return (
      <img
        mix={previewImage}
        src={crop ? uploadUrl(upload.destination, crop.fileName) : url}
        alt=""
      />
    );
  }
  // Uploaded media have no caption tracks
  if (upload.type === 'audio') {
    return <audio mix={player} controls src={url} />;
  }
  if (upload.type === 'video' && 'duration' in upload && 'width' in upload) {
    return (
      <video
        mix={[player, css({ maxWidth: '40rem', appearance: 'none' })]}
        preload="metadata"
        width={upload.width ?? undefined}
        height={upload.height ?? undefined}
        controls
        src={url}
      />
    );
  }
  return null;
}

function details(t: TFunction, upload: Media) {
  const link = (crop: { fileName: string; width?: number | null; height?: number | null }) => (
    <a mix={pinkLink} href={uploadUrl(upload.destination, crop.fileName)}>
      {crop.width}
      {' x '}
      {crop.height}
    </a>
  );
  if (upload.type === 'image' && 'crops' in upload) {
    return (
      <>
        <p>
          <strong>{t('image.fileType')}:</strong> {upload.mimeType}
        </p>
        <strong>{t('image.availableCrops')}:</strong>
        <br />
        {link({ fileName: upload.fileName, width: upload.width, height: upload.height })}
        {` - ${formatFileSize(upload.fileSize)} - ${t('image.original')}`}
        {upload.crops.map((crop) => (
          <>
            <br />
            {link(crop)}
            {` - ${formatFileSize(crop.fileSize)}`}
          </>
        ))}
      </>
    );
  }
  if (upload.type === 'audio' && 'images' in upload) {
    const [first, ...others] = cropsOf(upload);
    return (
      <>
        <strong>{t('audio.fileSize')}:</strong> {formatFileSize(upload.fileSize)}
        <br />
        <strong>{t('audio.fileType')}:</strong> {upload.mimeType}
        {first && (
          <>
            <img mix={previewImage} src={uploadUrl(upload.destination, first.fileName)} alt="" />
            <strong>{t('audio.showing')}:</strong>
            <br />
            {first.width}
            {' x '}
            {first.height}
          </>
        )}
        {others.length > 0 && (
          <>
            <br />
            <strong>{t('audio.otherCrops')}:</strong>
            {others.map((crop) => (
              <>
                <br />
                {link(crop)}
              </>
            ))}
          </>
        )}
      </>
    );
  }
  if (upload.type === 'video' && 'duration' in upload && 'width' in upload) {
    const duration = upload.duration
      ? t('videos.duration', {
          minutes: Math.floor(upload.duration / 60),
          seconds: Math.floor(upload.duration % 60),
        })
      : null;
    return (
      <>
        {/* The translation has <strong> around its label */}
        {duration && <span innerHTML={unsafeHTML(duration)} />}
        {duration && <br />}
        <strong>{t('videos.dimensions')}:</strong> {upload.width}
        {' x '}
        {upload.height}
      </>
    );
  }
  return null;
}

function mediaFields(t: TFunction, upload: Media, values?: SaveFailure['values']): Field[] {
  const placeholder = t('media.placeholder');
  const isImage = upload.type === 'image';
  return [
    {
      label: '',
      prop: 'title',
      type: 'custom',
      render: () => (
        <input
          type="text"
          name="title"
          value={values ? (values.title ?? '') : (upload.title ?? '')}
          placeholder={placeholder}
          aria-label={placeholder}
          mix={css(
            merge(input, {
              height: '2.25rem',
              width: '100%',
              padding: '0.25rem 0.5rem',
              ...text.xl,
            })
          )}
        />
      ),
    },
    {
      label: '',
      prop: 'preview',
      type: 'custom',
      render: () => (
        <>
          <strong>{t('media.originalName')}:</strong> {upload.originalName}
          {preview(upload)}
        </>
      ),
    },
    ...(isImage
      ? ([
          { label: t('media.caption'), prop: 'caption', type: 'textarea' },
          { label: t('media.altText'), prop: 'altText' },
        ] satisfies Field[])
      : ([
          { label: t('media.description'), prop: 'description', type: 'textarea' },
        ] satisfies Field[])),
  ];
}

async function editPage(context: AdminEditContext, failure?: SaveFailure) {
  const t = getAdminT();
  const { media: upload } = await loadMedia({ gql: context.admin.gql, id: context.params.id });
  if (!upload) {
    return renderAdminNotFound(context);
  }
  return renderEditPage(context, 'media', {
    fields: mediaFields(t, upload, failure?.values),
    data: upload,
    failure,
    meta: (
      <div mix={css({ marginBlock: '1.5rem', display: 'block' })}>
        <h2 mix={css({ marginBottom: '0.5rem', ...text.sm, fontWeight: 700 })}>
          {t('admin.details')}
        </h2>
        {details(t, upload)}
      </div>
    ),
  });
}

export const mediaEdit = createController(media.edit, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: formActions(editPage, updateMedia),
});
