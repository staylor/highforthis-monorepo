import { clientEntry, css, navigate, type Handle } from 'remix/component';

import { select } from '#/ui/public/styles.ts';

import { onChoice } from './on-choice.ts';

interface YearSelectProps {
  value: string;
  /** What the menu is of, for a screen reader: its choices are only years */
  label: string;
  /** What choosing a year does, for a screen reader to say before it happens */
  hint: string;
  /** The choice that's every year */
  placeholder: string;
  /** Each year's page, of videos or of the shows we've been to. */
  years: { year: number; href: string }[];
  /** The page for every year. */
  allHref: string;
}

/**
 * The year picker needs JavaScript because the year is a path segment (/videos/:year,
 * /shows/history/:year), not a query a GET form could submit.
 */
export const YearSelect = clientEntry(
  import.meta.url,
  function YearSelect(handle: Handle<YearSelectProps>) {
    const choose = onChoice(({ value }) => {
      const { years, allHref } = handle.props;
      navigate(years.find((choice) => String(choice.year) === value)?.href ?? allHref);
    });

    return () => (
      <>
        <select
          aria-label={handle.props.label}
          aria-describedby="year-select-hint"
          mix={[css(select), ...choose]}
        >
          <option value="">{handle.props.placeholder}</option>
          {handle.props.years.map(({ year }) => (
            <option value={String(year)} selected={String(year) === handle.props.value}>
              {year}
            </option>
          ))}
        </select>
        <span id="year-select-hint" hidden>
          {handle.props.hint}
        </span>
      </>
    );
  }
);
