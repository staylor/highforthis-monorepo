import { clientEntry, css, navigate, type Handle } from 'remix/component';

import { onChoice } from './on-choice.ts';
import { quietButton, select } from './styles.ts';

/** One of the filters: a cuisine or a neighborhood to pick */
interface PlacesFilter {
  name: string;
  label: string;
  /** The choice that's every one */
  all: string;
  value?: string;
  choices: { name: string; slug: string }[];
}

interface PlacesFiltersProps {
  /** The page they filter */
  action: string;
  filters: PlacesFilter[];
  /** What choosing does, for a screen reader to say before it happens */
  hint: string;
  /** The button there is without a script */
  submit: string;
}

const row = css({ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' });
const menu = css({ ...select, maxWidth: '100%' });
const button = css({ ...quietButton, '@media (scripting: enabled)': { display: 'none' } });

/** The cuisine and the neighborhood of the places to show, which are in the page's address. */
export const PlacesFilters = clientEntry(
  import.meta.url,
  function PlacesFilters(handle: Handle<PlacesFiltersProps>) {
    // The form would put the menus that are on every choice in the address too, and go to the top
    const choose = onChoice(({ form }) => {
      if (!form) return;
      const chosen = new URLSearchParams();
      for (const [name, value] of new FormData(form)) {
        if (typeof value === 'string' && value) chosen.set(name, value);
      }
      const { action } = handle.props;
      void navigate(chosen.size ? `${action}?${chosen}` : action, { resetScroll: false });
    });

    return () => {
      const { action, filters, hint, submit } = handle.props;
      return (
        <form action={action} mix={row}>
          {filters.map(({ name, label, all, value, choices }) => (
            <select
              key={name}
              name={name}
              aria-label={label}
              aria-describedby="places-filters-hint"
              mix={[menu, ...choose]}
            >
              <option value="">{all}</option>
              {choices.map((choice) => (
                <option key={choice.slug} value={choice.slug} selected={choice.slug === value}>
                  {choice.name}
                </option>
              ))}
            </select>
          ))}
          <button type="submit" mix={button}>
            {submit}
          </button>
          <span id="places-filters-hint" hidden>
            {hint}
          </span>
        </form>
      );
    };
  }
);
