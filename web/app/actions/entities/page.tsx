import { gql } from 'graphql-tag';
import { css, type Handle } from 'remix/component';

import { pointOf } from '#/lib/areas.ts';
import { FORMATS } from '#/lib/locales.ts';
import { mapLibrary, mapWords } from '#/lib/maplibre-bundle.ts';
import { venueCapacity } from '#/lib/structured-data.ts';
import { routes } from '#/routes.ts';
import type { ArtistQuery, ShowsGrid_ShowsFragment, VenueQuery } from '#/types/graphql.ts';
import { getApp } from '#/ui/app-context.tsx';
import { ArtistLinks, Billing } from '#/ui/artist.tsx';
import { lines } from '#/ui/lines.tsx';
import { PageHeader } from '#/ui/page-header.tsx';
import { cropFor, externalUrl, uploadUrl } from '#/ui/public/media.ts';
import { md, pinkButton, text } from '#/ui/public/styles.ts';
import { VenueMap } from '#/ui/public/venue-map.tsx';
import { SectionHeader } from '#/ui/section-header.tsx';
import { Attended, attendedFragment, Shows, showsGridFragment } from '#/ui/shows/shows.tsx';
import { trans } from '#/ui/trans.tsx';

export const artistQuery = gql`
  query Artist($first: Int, $slug: String!) {
    artist(slug: $slug) {
      id
      name
      slug
      website
      appleMusic {
        id
        url
        artwork {
          url
        }
      }
    }
    attended: shows(artist: { slug: $slug }, attended: true, first: $first) {
      ...Attended_shows
    }
    shows(artist: { slug: $slug }, first: $first, latest: true) {
      ...ShowsGrid_shows
    }
  }
  ${attendedFragment}
  ${showsGridFragment}
`;

/**
 * The shows coming up for an artist or at a venue, under the heading the home page gives its own.
 * Nothing when there are none.
 */
function Upcoming(handle: Handle<{ shows?: ShowsGrid_ShowsFragment | null; hideVenue?: boolean }>) {
  const { t, pages } = getApp(handle);

  return () => {
    const { shows, hideVenue } = handle.props;
    if (!shows?.edges.length) {
      return null;
    }
    return (
      <section mix={css({ marginTop: '3rem' })}>
        <SectionHeader
          label={t('shows.recommended')}
          viewAllLink={pages.shows.index.href()}
          viewAllText={t('shows.all')}
        />
        <Shows shows={shows} hideVenue={hideVenue} />
      </section>
    );
  };
}

export function ArtistPage(handle: Handle<{ data: ArtistQuery }>) {
  const { t } = getApp(handle);

  return () => {
    const { artist, shows, attended } = handle.props.data;
    if (!artist) {
      return null;
    }
    return (
      <>
        <Billing name={artist.name} data={artist.appleMusic}>
          <PageHeader
            eyebrow={t('artists.label')}
            title={artist.name}
            styles={{ marginBottom: '1.25rem' }}
          />
          <ArtistLinks website={artist.website} data={artist.appleMusic || {}} />
        </Billing>
        <Upcoming shows={shows} />
        {attended && <Attended shows={attended} relation="artist" />}
      </>
    );
  };
}

export const venueQuery = gql`
  query Venue($first: Int, $slug: String!) {
    attended: shows(attended: true, first: $first, venue: { slug: $slug }) {
      ...Attended_shows
    }
    shows(first: $first, latest: true, venue: { slug: $slug }) {
      ...ShowsGrid_shows
    }
    venue(slug: $slug) {
      id
      address
      capacity
      city
      name
      permanentlyClosed
      postalCode
      slug
      state
      streetAddress
      website
      coordinates {
        latitude
        longitude
      }
      featuredMedia {
        id
        destination
        fileName
        type
        ... on ImageUpload {
          altText
          crops {
            fileName
            height
            width
          }
        }
      }
    }
  }
  ${attendedFragment}
  ${showsGridFragment}
`;

export function VenuePage(handle: Handle<{ data: VenueQuery }>) {
  const { t, locale } = getApp(handle);

  return () => {
    const { venue, shows, attended } = handle.props.data;
    if (!venue) {
      return null;
    }
    const website = externalUrl(venue.website);
    const point = pointOf(venue);
    let firstImage = true;
    return (
      <>
        {venue.featuredMedia?.map((media) => {
          if (!('crops' in media)) {
            return null;
          }
          const priority = firstImage;
          firstImage = false;
          const crop = cropFor(media, 640);
          return (
            <img
              mix={css({ marginBottom: '1.5rem', borderRadius: '0.75rem' })}
              alt=""
              width={crop.width ?? undefined}
              height={crop.height ?? undefined}
              fetchPriority={priority ? 'high' : undefined}
              loading={priority ? undefined : 'lazy'}
              src={uploadUrl(media.destination, crop.fileName)}
            />
          );
        })}
        <div
          mix={css({
            display: 'flex',
            flexDirection: 'column',
            gap: '2rem',
            [md]: { flexDirection: 'row', justifyContent: 'space-between' },
          })}
        >
          <div>
            <PageHeader
              eyebrow={t('venues.label')}
              title={venue.name}
              styles={{ marginBottom: '1.25rem' }}
            />
            {venue.permanentlyClosed && (
              <p
                mix={css({
                  marginBottom: '1rem',
                  display: 'inline-block',
                  borderRadius: '0.5rem',
                  backgroundColor: 'var(--pink)',
                  padding: '0.25rem 0.75rem',
                  ...text.sm,
                  fontWeight: 700,
                  color: '#fff',
                })}
              >
                {t('venues.permanentlyClosed')}.
              </p>
            )}
            {venue.address && (
              <p
                mix={css({
                  marginBottom: '0.75rem',
                  ...text.sm,
                  color: 'var(--muted)',
                })}
              >
                {lines(venue.address)}
              </p>
            )}
            {venue.capacity && (
              <p mix={css({ marginBottom: '1.25rem', ...text.sm })}>
                {trans(
                  t,
                  'venues.capacity',
                  {
                    capacity:
                      venueCapacity(venue.capacity)?.toLocaleString(FORMATS[locale]) ??
                      venue.capacity,
                  },
                  {
                    Bold: (children) => <strong>{children}</strong>,
                    Muted: (children) => (
                      <span mix={css({ color: 'var(--muted)' })}>{children}</span>
                    ),
                  }
                )}
              </p>
            )}
            {website && (
              <a href={website} target="_blank" rel="noreferrer" mix={css(pinkButton)}>
                {t('venues.website')} →
              </a>
            )}
          </div>
          {point && (
            <VenueMap
              library={mapLibrary}
              latitude={point.latitude}
              longitude={point.longitude}
              preview={{
                light: routes.venueMap.href(
                  { slug: venue.slug, theme: 'light' },
                  {
                    searchParams: {
                      at: `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`,
                    },
                  }
                ),
                dark: routes.venueMap.href(
                  { slug: venue.slug, theme: 'dark' },
                  {
                    searchParams: {
                      at: `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`,
                    },
                  }
                ),
              }}
              priority={firstImage}
              mapsUrl={`https://maps.apple.com/?${new URLSearchParams({
                q: venue.name,
                ll: `${point.latitude},${point.longitude}`,
                z: '18',
              })}`}
              words={{
                ...mapWords(t, t('venues.map', { name: venue.name })),
                attribution: t('map.attribution'),
                openInMaps: t('venues.openInMaps'),
              }}
            />
          )}
        </div>
        <Upcoming shows={shows} hideVenue />
        {attended && <Attended shows={attended} relation="venue" />}
      </>
    );
  };
}
