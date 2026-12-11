import { css } from 'remix/component';
import { createController } from 'remix/router';

import { backTo, renderAdminPage, type AdminContext } from '#/actions/admin/render-page.tsx';
import { isRedirect } from '#/lib/admin/forms.ts';
import { getAdminT } from '#/lib/i18n.ts';
import { requireAdmin, sameOrigin } from '#/middleware/admin.ts';
import { routes } from '#/routes.ts';
import { Search } from '#/ui/admin/list-table.tsx';
import { Alert, Heading } from '#/ui/admin/page.tsx';
import { CoverPicker } from '#/ui/admin/public/cover-picker.tsx';
import { text } from '#/ui/public/styles.ts';

import { addAlbumCovers, searchAlbumCovers } from './data.ts';

// Album covers from Apple Music to add to the media: a search, then the covers to pick from.

const media = routes.admin.media;

async function renderAlbumCoversPage(context: AdminContext, options: { failed?: boolean } = {}) {
  const t = getAdminT();
  const { appleMusicAlbums: results } = await searchAlbumCovers({
    gql: context.admin.gql,
    searchParams: context.url.searchParams,
  });
  const label = t('media.albumCovers.heading');
  let body;
  if (results?.error) {
    body = <Alert>{results.error}</Alert>;
  } else if (!results) {
    body = <p mix={css({ marginBlock: '1rem', ...text.sm })}>{t('media.albumCovers.hint')}</p>;
  } else if (results.albums.length === 0) {
    body = <p mix={css({ marginBlock: '2.5rem' })}>{t('media.albumCovers.empty')}</p>;
  } else {
    const albums = results.albums.map(({ id, name, artistName, releaseDate, cover, artwork }) => ({
      id,
      name,
      artistName,
      cover,
      details: [
        releaseDate?.slice(0, 4),
        artwork.width && artwork.height && `${artwork.width} × ${artwork.height}`,
      ]
        .filter(Boolean)
        .join(' · '),
    }));
    // Client navigation keeps the picker, and what's picked in it, from one search to the next.
    // Keyed by the search term, another search starts with nothing picked, while a failed add
    // keeps the picker even if Apple Music's result order shifts slightly.
    const term = context.url.searchParams.get('search')?.trim() ?? '';
    body = (
      <div data-rmx-key={term}>
        <CoverPicker
          albums={albums}
          labels={{
            add: Array.from({ length: albums.length + 1 }, (_, count) =>
              t('media.albumCovers.add', { count })
            ),
            adding: t('media.albumCovers.adding'),
          }}
        />
      </div>
    );
  }
  return renderAdminPage(
    context,
    <>
      <Heading>{label}</Heading>
      <Search placeholder={t('media.albumCovers.search')} />
      <div mix={css({ clear: 'both' })}>
        {options.failed && <Alert>{t('media.albumCovers.failed')}</Alert>}
        {body}
      </div>
    </>,
    { title: label, status: options.failed ? 502 : undefined }
  );
}

export const mediaAlbumCovers = createController(media.albumCovers, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: {
    index(context) {
      return renderAlbumCoversPage(context);
    },

    // Adds the picked covers, then goes to the media list, which says how many
    async action(context) {
      const formData = await context.request.formData();
      const result = await addAlbumCovers({ gql: context.admin.gql, formData });
      if (isRedirect(result)) {
        return backTo(result);
      }
      return renderAlbumCoversPage(context, { failed: true });
    },
  },
});
