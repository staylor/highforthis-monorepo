import { css } from 'remix/component';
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
import type { VenueEditQuery, VenuesAdminQuery } from '#/types/graphql.ts';
import { EntityShows, PageLink } from '#/ui/admin/entity.tsx';
import type { Field } from '#/ui/admin/form.tsx';
import { Thumbnail, TitleCell, toggleColumn } from '#/ui/admin/list-table.tsx';
import { pinkLink, wideInput } from '#/ui/admin/public/styles.ts';
import { text } from '#/ui/public/styles.ts';

import {
  createVenue,
  deleteVenues,
  loadVenue,
  loadVenues,
  saveVenueFlag,
  updateVenue,
} from './data.ts';

// Each form route has its own controller, since controller middleware doesn't apply to nested
// route maps.

const venues = routes.admin.venues;

type VenueRow = NonNullable<VenuesAdminQuery['venues']>['edges'][number]['node'];
type Venue = NonNullable<VenueEditQuery['venue']>;

function venueFields(t: TFunction, venue?: Venue, values?: SaveFailure['values']): Field[] {
  // What a save that failed submitted, or what's saved
  const coordinates = values ? values.coordinates : venue?.coordinates;
  const coordinate = (axis: 'latitude' | 'longitude') => {
    const label = t(`venues.${axis}`);
    return (
      <input
        type="text"
        name={`coordinates[${axis}]`}
        value={String(coordinates?.[axis] ?? '')}
        placeholder={label}
        aria-label={label}
        mix={wideInput}
      />
    );
  };
  return [
    { label: t('entity.name'), prop: 'name', required: true },
    // The slug comes from the name when the venue is added
    ...(venue?.slug ? [{ label: t('entity.slug'), prop: 'slug', required: true }] : []),
    { label: t('entity.description'), prop: 'description', type: 'textarea' },
    { label: t('entity.website'), prop: 'website' },
    {
      label: t('venues.listingsUrl'),
      prop: 'listingsUrl',
      inputType: 'url',
      placeholder: t('venues.listingsUrlPlaceholder'),
    },
    { label: t('venues.capacity'), prop: 'capacity' },
    { label: t('venues.streetAddress'), prop: 'streetAddress', type: 'textarea' },
    { label: t('venues.city'), prop: 'city' },
    { label: t('venues.state'), prop: 'state' },
    { label: t('venues.postalCode'), prop: 'postalCode' },
    {
      label: t('venues.coordinates'),
      prop: 'coordinates',
      type: 'custom',
      group: true,
      render: () => (
        <>
          {coordinate('latitude')}
          {coordinate('longitude')}
        </>
      ),
    },
    mediaField({
      label: t('entity.featuredMedia'),
      prop: 'featuredMedia',
      media: venue?.featuredMedia,
      buttonText: t('entity.setFeaturedMedia'),
    }),
    { label: t('entity.excludeFromSearch'), prop: 'excludeFromSearch', type: 'checkbox' },
    { label: t('venues.permanentlyClosed'), prop: 'permanentlyClosed', type: 'checkbox' },
  ];
}

export const venuesList = createController(venues.list, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: {
    async index(context) {
      const t = getAdminT();
      const { venues: connection } = await loadVenues({
        gql: context.admin.gql,
        searchParams: context.url.searchParams,
      });
      const venueName = (venue: VenueRow) => venue.name;
      const columns = [
        {
          styles: { width: '4rem' },
          render: (venue: VenueRow) => {
            const [media] = venue.featuredMedia ?? [];
            return (
              media &&
              'crops' in media && (
                <Thumbnail upload={{ destination: media.destination, crops: media.crops }} />
              )
            );
          },
        },
        {
          label: t('entity.name'),
          render: (venue: VenueRow) => (
            <TitleCell
              href={venues.edit.index.href({ id: venue.id })}
              title={venue.name}
              id={venue.id}
            />
          ),
        },
        { label: t('entity.slug'), render: (venue: VenueRow) => venue.slug },
        {
          label: t('entity.website'),
          render: (venue: VenueRow) =>
            venue.website && (
              <a mix={pinkLink} href={venue.website} target="_blank" rel="noreferrer">
                {venue.website}
              </a>
            ),
        },
        { label: t('venues.capacity'), render: (venue: VenueRow) => venue.capacity },
        { label: t('venues.address'), render: (venue: VenueRow) => venue.address },
        toggleColumn('excludeFromSearch', t('entity.excludeFromSearch'), venueName),
        toggleColumn('permanentlyClosed', t('venues.permanentlyClosed'), venueName),
      ];

      return renderListPage(context, 'venues', {
        connection,
        columns,
        refused: (count) => t('venues.deleteRefused', { count }),
      });
    },

    action: listAction(deleteVenues, {
      flags: ['excludeFromSearch', 'permanentlyClosed'],
      save: saveVenueFlag,
    }),
  },
});

function addPage(context: AdminPageContext, failure?: SaveFailure) {
  return renderAddPage(context, 'venues', {
    fields: venueFields(getAdminT(), undefined, failure?.values),
    failure,
  });
}

export const venuesAdd = createController(venues.add, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: formActions(addPage, createVenue),
});

async function editPage(context: AdminEditContext, failure?: SaveFailure) {
  const t = getAdminT();
  const { venue, shows } = await loadVenue({ gql: context.admin.gql, id: context.params.id });
  if (!venue) {
    return renderAdminNotFound(context);
  }
  const venueShows = (shows?.edges ?? []).map(({ node }) => ({
    id: node.id,
    schedule: node.schedule,
    name: node.title || node.artists.map((artist) => artist.name).join(' / '),
  }));
  return renderEditPage(context, 'venues', {
    links: (
      <>
        <PageLink href={routes.venue.href({ slug: venue.slug })}>{t('venues.view')}</PageLink>
        {venue.listingsUrl && (
          <a
            href={routes.admin.shows.listings.index.href({ venueId: venue.id })}
            mix={[pinkLink, css({ display: 'inline-block', ...text.sm })]}
          >
            {t('shows.listings.view')}
          </a>
        )}
      </>
    ),
    fields: venueFields(t, venue, failure?.values),
    data: venue,
    failure,
    meta: venueShows.length > 0 && <EntityShows shows={venueShows} />,
  });
}

export const venuesEdit = createController(venues.edit, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: formActions(editPage, updateVenue),
});
