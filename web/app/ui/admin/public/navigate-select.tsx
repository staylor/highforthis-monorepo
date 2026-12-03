import { clientEntry, css, navigate, type Handle } from 'remix/component';

import { onChoice } from '#/ui/public/on-choice.ts';

import { toolbarSelect } from './styles.ts';

// A select whose choices are pages, for a choice that's a path segment a GET form can't submit,
// such as the venue on /admin/show/listings/:venueId. Choosing one goes to its page.

interface NavigateSelectProps {
  value: string;
  placeholder: string;
  /** What choosing does, for a screen reader to say before it happens. */
  hint: string;
  choices: { label: string; href: string }[];
}

export const NavigateSelect = clientEntry(
  import.meta.url,
  function NavigateSelect(handle: Handle<NavigateSelectProps>) {
    const choose = onChoice((select) => {
      if (select.value) {
        navigate(select.value);
      }
    });

    return () => {
      const { value, placeholder, hint, choices } = handle.props;
      return (
        <>
          <select
            aria-label={placeholder}
            aria-describedby="navigate-select-hint"
            mix={[css(toolbarSelect), ...choose]}
          >
            <option value="">{placeholder}</option>
            {choices.map((choice) => (
              <option value={choice.href} selected={choice.href === value}>
                {choice.label}
              </option>
            ))}
          </select>
          <span id="navigate-select-hint" hidden>
            {hint}
          </span>
        </>
      );
    };
  }
);
