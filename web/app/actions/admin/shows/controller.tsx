import { css } from 'remix/component';
import { createController } from 'remix/router';

import { calendarDate } from '@highforthis/shared/time';

import {
  formActions,
  listAction,
  renderAddPage,
  renderAdminNotFound,
  renderEditPage,
  renderListPage,
  type AdminContext,
  type AdminEditContext,
} from '#/actions/admin/render-page.tsx';
import { dateTime } from '#/lib/admin/date-time.ts';
import type { SaveFailure } from '#/lib/admin/forms.ts';
import { getAdminT, type TFunction } from '#/lib/i18n.ts';
import { requireAdmin, sameOrigin } from '#/middleware/admin.ts';
import { routes } from '#/routes.ts';
import type { ShowEditQuery, ShowEntitiesQuery, ShowsAdminQuery } from '#/types/graphql.ts';
import type { Field } from '#/ui/admin/form.tsx';
import { TitleCell, toggleColumn } from '#/ui/admin/list-table.tsx';
import { Message } from '#/ui/admin/message.tsx';
import { HeaderAdd } from '#/ui/admin/page.tsx';
import { EntitiesPicker } from '#/ui/admin/public/entities-picker.tsx';
import { input, pinkLink, select } from '#/ui/admin/public/styles.ts';
import { formatArtists, formatShowLink } from '#/ui/shows/utils.ts';

import {
  createShow,
  deleteShows,
  loadNewShow,
  loadShow,
  loadShows,
  saveShowFlag,
  updateShow,
} from './data.ts';

// Each form route has its own controller, since controller middleware doesn't apply to nested
// route maps.

const shows = routes.admin.shows;

type ShowRow = NonNullable<ShowsAdminQuery['shows']>['edges'][number]['node'];
type ShowFormData = ShowEditQuery | ShowEntitiesQuery;

interface Entity {
  id: string;
  name: string;
}

/** The artists or venues to pick from, with the ones a show already has, sorted by name. */
function choices(saved: Entity[], connection?: { edges: { node: Entity }[] } | null) {
  const byId = new Map<string, Entity>();
  for (const entity of [...saved, ...(connection?.edges ?? []).map(({ node }) => node)]) {
    byId.set(entity.id, { id: entity.id, name: entity.name });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function showFields(t: TFunction, data: ShowFormData, values?: SaveFailure['values']): Field[] {
  const show = data.show;
  const artists = choices(show?.artists ?? [], data.artists);
  // What a save that failed submitted, or what's saved
  const venueId: string = values ? (values.venue ?? '') : (show?.venue?.id ?? '');
  const schedule = values?.schedule ??
    show?.schedule ?? {
      localDate: calendarDate(Date.now()).toString(),
      localTime: null,
      timeZone: '',
    };
  const picked: Entity[] = values
    ? [values.artists ?? []]
        .flat()
        .flatMap((id) => artists.find((artist) => artist.id === id) ?? [])
    : (show?.artists ?? []).map(({ id, name }) => ({ id, name }));
  const venueLink = (href: string, label: string, marginLeft: string) => (
    <a href={href} mix={[pinkLink, css({ marginLeft })]}>
      {label}
    </a>
  );
  return [
    { label: t('shows.title'), prop: 'title' },
    {
      label: t('shows.date'),
      prop: 'date',
      type: 'custom',
      render: () => (
        <input
          type="date"
          id="field-date"
          name="schedule[localDate]"
          value={schedule.localDate}
          required
          mix={css(input)}
        />
      ),
    },
    {
      label: t('shows.venueTime'),
      prop: 'localTime',
      type: 'custom',
      render: () => (
        <input
          type="time"
          step="0.001"
          id="field-localTime"
          name="schedule[localTime]"
          value={schedule.localTime ?? ''}
          mix={css(input)}
        />
      ),
    },
    {
      label: t('shows.timeZone'),
      prop: 'timeZone',
      type: 'custom',
      render: () => (
        <input
          type="text"
          id="field-timeZone"
          name="schedule[timeZone]"
          placeholder="America/New_York"
          value={schedule.timeZone ?? ''}
          mix={css(input)}
        />
      ),
    },
    {
      label: t('shows.artists'),
      prop: 'artists',
      type: 'custom',
      render: () => (
        <EntitiesPicker
          name="artists"
          selected={picked}
          choices={artists}
          placeholder="---"
          removeLabel={t('admin.remove')}
          id="field-artists"
        />
      ),
    },
    {
      label: t('shows.venue'),
      prop: 'venue',
      type: 'custom',
      render: () => (
        <>
          <select name="venue" id="field-venue" aria-label={t('shows.venue')} mix={select}>
            <option value="">---</option>
            {choices(show?.venue ? [show.venue] : [], data.venues).map((venue) => (
              <option value={venue.id} selected={venue.id === venueId}>
                {venue.name}
              </option>
            ))}
          </select>
          <p mix={css({ marginBlock: '0.5rem 2rem' })}>
            {venueLink(routes.admin.venues.add.index.href(), t('entity.add.venue'), '0.5rem')}
            {venueId &&
              venueLink(
                routes.admin.venues.edit.index.href({ id: venueId }),
                t('entity.edit.venue'),
                '1rem'
              )}
          </p>
        </>
      ),
    },
    { label: t('shows.url'), prop: 'url', inputType: 'url' },
    { label: t('shows.notes'), prop: 'notes', type: 'textarea' },
    { label: t('shows.attended.label'), prop: 'attended', type: 'checkbox' },
  ];
}

export const showsList = createController(shows.list, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: {
    async index(context) {
      const t = getAdminT();
      const { searchParams } = context.url;
      const { shows: connection } = await loadShows({ gql: context.admin.gql, searchParams });
      const columns = [
        {
          label: t('shows.title'),
          render: (show: ShowRow) => (
            <TitleCell
              href={shows.edit.index.href({ id: show.id })}
              title={show.title}
              id={show.id}
            />
          ),
        },
        {
          label: t('shows.artists'),
          render: (show: ShowRow) => {
            const [first] = show.artists;
            // A show's artists can all have been deleted
            if (!first) {
              return t('shows.noArtists');
            }
            const more = show.artists.length > 1 ? ` + ${show.artists.length - 1}` : '';
            return (
              <TitleCell
                href={routes.admin.artists.edit.index.href({ id: first.id })}
                title={`${first.name}${more}`}
                viewHref={formatShowLink(show)}
              />
            );
          },
        },
        {
          label: t('shows.venue'),
          render: ({ venue }: ShowRow) => (
            <TitleCell
              href={routes.admin.venues.edit.index.href({ id: venue.id })}
              title={venue.name}
              viewHref={routes.venue.href({ slug: venue.slug })}
            />
          ),
        },
        toggleColumn('attended', t('shows.attended.label'), (show: ShowRow) => formatArtists(show)),
        { label: t('shows.date'), render: (show: ShowRow) => dateTime(show.schedule) },
      ];

      return renderListPage(context, 'shows', {
        links: <HeaderAdd href={shows.bulk.index.href()} label={t('shows.bulk.nav')} />,
        messages: (
          <Message
            param="imported"
            text={(count) =>
              t('shows.bulk.success', {
                count,
                artistsCreated: Number(searchParams.get('artistsCreated') || 0),
                venuesCreated: Number(searchParams.get('venuesCreated') || 0),
              })
            }
          />
        ),
        connection,
        columns,
        rowName: (show: ShowRow) => formatArtists(show),
      });
    },

    action: listAction(deleteShows, { flags: ['attended'], save: saveShowFlag }),
  },
});

async function addPage(context: AdminContext, failure?: SaveFailure) {
  // The form starts out like the last show added, artists included
  const data = await loadNewShow({ gql: context.admin.gql });
  return renderAddPage(context, 'shows', {
    fields: showFields(getAdminT(), data, failure?.values),
    data: data.show,
    failure,
  });
}

export const showsAdd = createController(shows.add, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: formActions(addPage, createShow),
});

async function editPage(context: AdminEditContext, failure?: SaveFailure) {
  const data = await loadShow({ gql: context.admin.gql, id: context.params.id });
  if (!data.show) {
    return renderAdminNotFound(context);
  }
  return renderEditPage(context, 'shows', {
    fields: showFields(getAdminT(), data, failure?.values),
    data: data.show,
    failure,
  });
}

export const showsEdit = createController(shows.edit, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: formActions(editPage, updateShow),
});
