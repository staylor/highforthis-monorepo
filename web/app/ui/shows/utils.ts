import { clockAt, plainDate } from '@highforthis/shared/time';

import { DEFAULT_LOCALE, FORMATS, type Locale } from '#/lib/locales.ts';
import { pagesIn } from '#/routes.ts';
import type { Show } from '#/types/graphql.ts';
import { colorTransition, text } from '#/ui/public/styles.ts';

export const cell = { padding: '0.375rem 0.75rem', ...text.sm };

export const row = {
  ...colorTransition,
  '&:hover': {
    backgroundColor: 'light-dark(var(--neutral-50), var(--surface-dark-card))',
  },
};

// A formatter for each language and set of fields, made the first time it's used. The dates and
// times it formats are a venue's own, so it reads them as UTC and no clock moves them.
const formatters = new Map<string, Intl.DateTimeFormat>();
function format(locale: Locale, fields: Intl.DateTimeFormatOptions, value: Date) {
  const key = `${locale} ${JSON.stringify(fields)}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(FORMATS[locale], { ...fields, timeZone: 'UTC' });
    formatters.set(key, formatter);
  }
  // With plain spaces, where a language's format has ones that don't break
  return formatter.format(value).replace(/[\u00a0\u202f]/g, ' ');
}

/**
 * A date that stands on its own, as a heading or a label does: Spanish writes its days and months
 * in lower case, and starts a heading with a capital all the same.
 */
const heading = (text: string, locale: Locale) =>
  text.charAt(0).toLocaleUpperCase(FORMATS[locale]) + text.slice(1);

const utcDay = ({ year, month, day }: { year: number; month: number; day: number }) =>
  new Date(Date.UTC(year, month - 1, day));

/** A time of day as a show's is given: 8:00 PM */
export function formatClock(time: string, locale: Locale = DEFAULT_LOCALE) {
  const [hour, minute] = time.split(':');
  const value = new Date(Date.UTC(2000, 0, 1, Number(hour), Number(minute)));
  return format(locale, { hour: 'numeric', minute: '2-digit' }, value);
}

// History needs just the numeric date. A month or weekday costs a format only where it is used.
function dateParts(
  d: { month: number; day: number; year: number },
  locale: Locale,
  time?: string | null
) {
  const { month, day, year } = d;
  const value = utcDay(d);
  return {
    month,
    day,
    year,
    get monthName() {
      return heading(format(locale, { month: 'long' }, value), locale);
    },
    get weekday() {
      return heading(format(locale, { weekday: 'short' }, value), locale);
    },
    // The month and the day in the order the language has them: 06/14, or 14/06 in Spanish
    get formatted() {
      return format(locale, { month: '2-digit', day: '2-digit' }, value);
    },
    get time() {
      return time ? formatClock(time, locale) : null;
    },
  };
}

export function formatDate(timestamp: number, locale: Locale = DEFAULT_LOCALE) {
  const clock = clockAt(timestamp);
  return dateParts(clock, locale, clock.toPlainTime().toString());
}

export function formatSchedule(
  schedule: { localDate: string; localTime?: string | null },
  locale: Locale = DEFAULT_LOCALE
) {
  return dateParts(plainDate(schedule.localDate), locale, schedule.localTime);
}

/** A show's date in words, with its year, as a sentence has it: June 14, 2030 */
export function formatDay(schedule: { localDate: string }, locale: Locale) {
  const fields = { month: 'long', day: 'numeric', year: 'numeric' } as const;
  return format(locale, fields, utcDay(plainDate(schedule.localDate)));
}

/** A show's date over its own page, with its day of the week: Fri, June 14, 2030 */
export function formatShowDay(schedule: { localDate: string }, locale: Locale) {
  const fields = { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' } as const;
  return heading(format(locale, fields, utcDay(plainDate(schedule.localDate))), locale);
}

/** A show's date in numbers, with its year: 06/14/2030 */
export function formatNumericDay(schedule: { localDate: string }, locale: Locale) {
  const fields = { month: '2-digit', day: '2-digit', year: 'numeric' } as const;
  return format(locale, fields, utcDay(plainDate(schedule.localDate)));
}

/** A month over its shows: June 2030 */
export function formatMonth(schedule: { localDate: string }, locale: Locale) {
  const fields = { month: 'long', year: 'numeric' } as const;
  return heading(format(locale, fields, utcDay(plainDate(schedule.localDate))), locale);
}

/** A day with its month, short: Jun 14 */
export function formatMonthDay(schedule: { localDate: string }, locale: Locale) {
  const fields = { month: 'short', day: 'numeric' } as const;
  return heading(format(locale, fields, utcDay(plainDate(schedule.localDate))), locale);
}

// Newer than TypeScript's own types
interface WeekInfo {
  getWeekInfo(): { firstDay: number };
}

/** The day a language's week starts on, from 1 for Monday to 7 for Sunday */
export const firstDayOfWeek = (locale: Locale) =>
  (new Intl.Locale(FORMATS[locale]) as Intl.Locale & WeekInfo).getWeekInfo().firstDay;

/** The days of the week over a calendar's columns, from the day a language's week starts on */
export function formatWeekdays(locale: Locale) {
  return Array.from({ length: 7 }, (_, index) => {
    // January 1, 2001 was a Monday
    const value = utcDay({ year: 2001, month: 1, day: firstDayOfWeek(locale) + index });
    const name = (weekday: 'short' | 'long') => heading(format(locale, { weekday }, value), locale);
    return { short: name('short'), long: name('long') };
  });
}

/** The day it is where the site's shows are, as a sentence has it: Friday, June 14 */
export function formatToday(locale: Locale) {
  // The day's own date, read off New York's clocks
  const fields = { weekday: 'long', month: 'long', day: 'numeric' } as const;
  return format(locale, fields, utcDay(clockAt(Date.now())));
}

type ShowLike = Pick<Show, 'id' | 'title' | 'url'> & {
  artists: Array<Pick<Show['artists'][number], 'name' | 'slug'>>;
  venue?: Pick<Show['venue'], 'name'>;
};

/**
 * What to call a show: its title, or who's playing. A show can be left with neither when its
 * artists are deleted, and then it goes by where it is.
 */
export const formatArtists = (show: ShowLike) => {
  if (show.title) {
    return show.title;
  }
  return show.artists.map(({ name }) => name).join(' / ') || (show.venue?.name ?? '');
};

const smallWords = new Set(['a', 'and', 'at', 'of', 'the', '&']);

/** A name's initials, for an artist or place without artwork: Madison Square Garden is MSG */
export function initials(name: string) {
  const words = name.split(/\s+/).filter(Boolean);
  const kept = words.filter((word) => !smallWords.has(word.toLowerCase()));
  return (kept.length > 0 ? kept : words)
    .slice(0, 3)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
}

/**
 * A show's page, or its artist's when the show is one artist and nothing more, among a language's
 * pages.
 */
export const formatShowLink = (show: ShowLike, locale: Locale = DEFAULT_LOCALE) => {
  const pages = pagesIn(locale);
  const [artist, ...others] = show.artists;
  if (show.title || show.url || !artist || others.length > 0) {
    return pages.shows.show.href({ id: show.id });
  }
  return pages.artist.href({ slug: artist.slug });
};
