import { plainDate } from '@highforthis/shared/time';

/** A month in a URL's segments: /shows/calendar/2030/06 for 2030-06 */
export function monthParams(month: string) {
  const [year, number] = month.split('-');
  return { year, month: number };
}

/** The month a URL's segments name, if they name one: both digits of it, after a year's four */
export function monthFrom(year: string, month: string) {
  const value = `${year}-${month}`;
  return /^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(value) ? value : undefined;
}

/** A day's month: 2030-06 for 2030-06-14 */
export const monthOf = (day: string) => day.slice(0, 7);

/** The month that many months after another, or before it when it's negative */
export const addMonths = (month: string, months: number) =>
  monthOf(plainDate(`${month}-01`).add({ months }).toString());

/**
 * A month's days by week, as a calendar has them: seven to a week from the day the week starts on,
 * which is 1 for Monday to 7 for Sunday, with nothing where another month's days would be. The weeks
 * that are over by `today` are left out, and the one it's in is whole.
 */
export function weeksOf(month: string, firstDayOfWeek: number, today = '') {
  const first = plainDate(`${month}-01`);
  const before = (first.dayOfWeek - firstDayOfWeek + 7) % 7;
  return Array.from({ length: Math.ceil((before + first.daysInMonth) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (__, weekday) => {
      const day = week * 7 + weekday - before + 1;
      return day >= 1 && day <= first.daysInMonth
        ? `${month}-${String(day).padStart(2, '0')}`
        : undefined;
    })
  ).filter((week) => week.some((day) => day && day >= today));
}
