import { css } from 'remix/component';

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
import { adminController } from '#/middleware/admin.ts';
import { routes } from '#/routes.ts';
import type { ArtistEditQuery, ArtistsAdminQuery } from '#/types/graphql.ts';
import { EntityShows, PageLink } from '#/ui/admin/entity.tsx';
import type { Field } from '#/ui/admin/form.tsx';
import { TitleCell, toggleColumn } from '#/ui/admin/list-table.tsx';
import { pinkLink } from '#/ui/admin/public/styles.ts';
import { artworkUrl, externalUrl } from '#/ui/public/media.ts';

import {
  createArtist,
  deleteArtists,
  loadArtist,
  loadArtists,
  saveArtistFlag,
  updateArtist,
} from './data.ts';

const block = css({ display: 'block' });

// Each form route has its own controller, since controller middleware doesn't apply to nested
// route maps.

const artists = routes.admin.artists;

type ArtistRow = NonNullable<ArtistsAdminQuery['artists']>['edges'][number]['node'];
type Artist = NonNullable<ArtistEditQuery['artist']>;

function artistFields(t: TFunction, artist?: Artist): Field[] {
  const artwork = artist?.appleMusic?.artwork?.url;
  return [
    ...(artwork
      ? [
          {
            label: '',
            prop: 'artwork',
            type: 'custom' as const,
            render: () => (
              <img
                src={artworkUrl(artwork, 300)}
                alt={artist?.name}
                mix={css({ marginBlock: '1rem', borderRadius: '0.25rem' })}
              />
            ),
          },
        ]
      : []),
    { label: t('entity.name'), prop: 'name', required: true },
    // The slug comes from the name when the artist is added
    ...(artist?.slug ? [{ label: t('entity.slug'), prop: 'slug', required: true }] : []),
    { label: t('entity.description'), prop: 'description', type: 'textarea' },
    { label: t('entity.website'), prop: 'website', inputType: 'url' },
    mediaField({
      label: t('entity.featuredMedia'),
      prop: 'featuredMedia',
      media: artist?.featuredMedia,
      buttonText: t('entity.setFeaturedMedia'),
    }),
    { label: t('entity.excludeFromSearch'), prop: 'excludeFromSearch', type: 'checkbox' },
  ];
}

export const artistsList = adminController(artists.list, {
  async index(context) {
    const t = getAdminT();
    const { artists: connection } = await loadArtists({
      gql: context.admin.gql,
      searchParams: context.url.searchParams,
    });
    const columns = [
      {
        styles: { width: '4rem' },
        render: (artist: ArtistRow) => {
          const artwork = artist.appleMusic?.artwork?.url;
          if (!artwork) {
            return null;
          }
          const image = (
            <img
              src={artworkUrl(artwork, 44)}
              alt={artist.name}
              width={44}
              height={44}
              loading="lazy"
              mix={block}
            />
          );
          const appleUrl = externalUrl(artist.appleMusic?.url);
          return appleUrl ? (
            <a href={appleUrl} target="_blank" rel="noreferrer" mix={block}>
              {image}
            </a>
          ) : (
            image
          );
        },
      },
      {
        label: t('entity.name'),
        render: (artist: ArtistRow) => (
          <TitleCell
            href={artists.edit.index.href({ id: artist.id })}
            title={artist.name}
            id={artist.id}
          />
        ),
      },
      { label: t('entity.slug'), render: (artist: ArtistRow) => artist.slug },
      toggleColumn(
        'excludeFromSearch',
        t('entity.excludeFromSearch'),
        (artist: ArtistRow) => artist.name
      ),
      {
        label: t('entity.website'),
        render: (artist: ArtistRow) => {
          const website = externalUrl(artist.website);
          return website ? (
            <a mix={pinkLink} href={website} target="_blank" rel="noreferrer">
              {website}
            </a>
          ) : (
            artist.website
          );
        },
      },
    ];
    return renderListPage(context, 'artists', { connection, columns });
  },

  action: listAction(deleteArtists, { flags: ['excludeFromSearch'], save: saveArtistFlag }),
});

function addPage(context: AdminPageContext, failure?: SaveFailure) {
  return renderAddPage(context, 'artists', { fields: artistFields(getAdminT()), failure });
}

export const artistsAdd = adminController(artists.add, formActions(addPage, createArtist));

async function editPage(context: AdminEditContext, failure?: SaveFailure) {
  const t = getAdminT();
  const { artist, shows } = await loadArtist({ gql: context.admin.gql, id: context.params.id });
  if (!artist) {
    return renderAdminNotFound(context);
  }
  const artistShows = (shows?.edges ?? []).map(({ node }) => ({
    id: node.id,
    schedule: node.schedule,
    name: node.venue?.name ?? '',
  }));
  return renderEditPage(context, 'artists', {
    links: (
      <PageLink href={routes.artist.href({ slug: artist.slug })}>{t('artists.view')}</PageLink>
    ),
    fields: artistFields(t, artist),
    data: artist,
    failure,
    meta: artistShows.length > 0 && <EntityShows shows={artistShows} />,
  });
}

export const artistsEdit = adminController(artists.edit, formActions(editPage, updateArtist));
