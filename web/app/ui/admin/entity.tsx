import { css, type Handle, type RemixNode } from 'remix/component';

import { submittedGroup, type SaveFailure } from '#/lib/admin/forms.ts';
import { routes } from '#/routes.ts';
import { text } from '#/ui/public/styles.ts';
import { formatSchedule } from '#/ui/shows/utils.ts';

import { getAdmin } from './context.tsx';
import { label, pinkLink, wideInput } from './public/styles.ts';

export function PageLink(handle: Handle<{ href: string; children?: RemixNode }>) {
  return () => (
    <a
      href={handle.props.href}
      target="_blank"
      rel="noreferrer"
      mix={[pinkLink, css({ marginInline: '1rem', display: 'inline-block', ...text.sm })]}
    >
      {handle.props.children}
    </a>
  );
}

interface CoordinatePair {
  latitude?: unknown;
  longitude?: unknown;
}

/** The boxes for a place's coordinates, which a form sends as `coordinates[latitude]` and so on */
export function CoordinateInputs(
  handle: Handle<{ coordinates?: CoordinatePair | null; values?: SaveFailure['values'] }>
) {
  return () => {
    const { t } = getAdmin(handle);
    const { coordinates, values } = handle.props;
    const submitted = submittedGroup(values?.coordinates);
    const axes = ['latitude', 'longitude'] as const;
    return (
      <>
        {axes.map((axis) => (
          <input
            type="text"
            name={`coordinates[${axis}]`}
            value={String((values ? submitted : coordinates)?.[axis] ?? '')}
            placeholder={t(`venues.${axis}`)}
            aria-label={t(`venues.${axis}`)}
            mix={wideInput}
          />
        ))}
        {/*
          What the boxes started with, which a failed save's form keeps, so a save can tell whether
          they were changed. They come after both boxes: a form that was open before these were
          here is updated in place when a save fails, each input from the one in its position.
        */}
        {axes.map((axis) => {
          const saved = axis === 'latitude' ? 'savedLatitude' : 'savedLongitude';
          return (
            <input
              type="hidden"
              name={`coordinates[${saved}]`}
              value={String((values ? submitted?.[saved] : coordinates?.[axis]) ?? '')}
            />
          );
        })}
      </>
    );
  };
}

interface EntityShow {
  id: string;
  schedule: { localDate: string };
  /** Who played, or where, whichever the page isn't about. */
  name: string;
}

const SHOWN = 10;

/**
 * An artist's or venue's shows under a "Shows" label, newest first, each linking to its edit
 * page. The first ten show, and the rest are under "Show More", a <details> element, so it opens
 * without JavaScript.
 */
export function EntityShows(handle: Handle<{ shows: EntityShow[] }>) {
  return () => {
    const { t } = getAdmin(handle);
    const { shows } = handle.props;
    const item = (show: EntityShow) => {
      const date = formatSchedule(show.schedule);
      const href = routes.admin.shows.edit.index.href({ id: show.id });
      return (
        <li mix={css({ marginBlock: '0.75rem' })}>
          <a href={href} mix={pinkLink}>
            {date.formatted}/{date.year} {show.name}
          </a>
        </li>
      );
    };
    return (
      <div mix={css({ marginBlock: '1.5rem', display: 'block' })}>
        <span mix={label}>{t('entity.shows')}</span>
        <ul>{shows.slice(0, SHOWN).map(item)}</ul>
        {shows.length > SHOWN && (
          <details>
            <summary mix={css({ cursor: 'pointer', ...text.sm, textDecoration: 'underline' })}>
              {t('entity.showMore')}
            </summary>
            <ul>{shows.slice(SHOWN).map(item)}</ul>
          </details>
        )}
        <a
          href={routes.admin.shows.add.index.href()}
          mix={css({ marginTop: '2rem', display: 'inline-block', textDecoration: 'underline' })}
        >
          {t('shows.add')}
        </a>
      </div>
    );
  };
}
