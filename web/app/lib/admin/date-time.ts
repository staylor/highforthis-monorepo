import { formatDate, formatSchedule } from '#/ui/shows/utils.ts';

export function dateTime(value: number | Parameters<typeof formatSchedule>[0]) {
  const { formatted, year, time } =
    typeof value === 'number' ? formatDate(value) : formatSchedule(value);
  return `${formatted}/${year}${time ? ' at ' + time.toLowerCase().replace(' ', '') : ''}`;
}
