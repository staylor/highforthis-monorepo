import { clientEntry, css, navigate, type Handle } from 'remix/component';

import { colorTransition, text } from '#/ui/public/styles.ts';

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
    const choose = onChoice((select) => {
      const { years, allHref } = handle.props;
      navigate(years.find((choice) => String(choice.year) === select.value)?.href ?? allHref);
    });

    return () => (
      <>
        <select
          aria-label={handle.props.label}
          aria-describedby="year-select-hint"
          mix={[
            css({
              height: '2.25rem',
              borderRadius: '0.5rem',
              borderColor: 'light-dark(var(--neutral-300), rgb(255 255 255 / 0.1))',
              backgroundColor: 'light-dark(#fff, var(--surface-dark-elevated))',
              paddingBlock: 0,
              paddingRight: '2.25rem',
              ...text.sm,
              boxShadow: 'var(--shadow-xs)',
              cursor: 'pointer',
              ...colorTransition,
              '&:hover': {
                borderColor: 'light-dark(var(--neutral-400), rgb(255 255 255 / 0.25))',
              },
              '&:focus': {
                borderColor: 'var(--pink)',
                boxShadow: '0 0 0 3px rgb(229 0 130 / 0.25), var(--shadow-xs)',
              },
            }),
            ...choose,
          ]}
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
