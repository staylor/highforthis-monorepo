import { clientEntry, css, navigate, type Handle } from 'remix/component';

import { onChoice } from '#/ui/public/on-choice.ts';

import { toolbarSelect } from './styles.ts';

// A select that acts as soon as a choice is made. In a form it submits the form, which has a button
// to do that without JavaScript. On its own its values are pages, and it goes to the one chosen: for
// a choice that's a path segment a GET form can't submit, such as the venue on
// /admin/show/listings/:venueId.

interface ChoiceSelectProps {
  name: string;
  value: string;
  /** The empty choice, which removes a filter. */
  placeholder: string;
  /** What choosing does, for a screen reader to say before it happens. */
  hint: string;
  choices: { label: string; value: string }[];
}

export const ChoiceSelect = clientEntry(
  import.meta.url,
  function ChoiceSelect(handle: Handle<ChoiceSelectProps>) {
    const choose = onChoice(({ form, value }) => {
      if (form) {
        form.requestSubmit();
      } else if (value) {
        navigate(value);
      }
    });

    return () => {
      const { name, value, placeholder, hint, choices } = handle.props;
      return (
        <>
          <select
            name={name}
            aria-label={placeholder}
            aria-describedby={`${name}-hint`}
            mix={[css(toolbarSelect), ...choose]}
          >
            <option value="">{placeholder}</option>
            {choices.map((choice) => (
              <option value={choice.value} selected={choice.value === value}>
                {choice.label}
              </option>
            ))}
          </select>
          <span id={`${name}-hint`} hidden>
            {hint}
          </span>
        </>
      );
    };
  }
);
