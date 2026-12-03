import { clientEntry, css, type Handle } from 'remix/component';

import { onChoice } from '#/ui/public/on-choice.ts';

import { toolbarSelect } from './styles.ts';

// Submits its GET form as soon as a choice is made. Without JavaScript, the form's Apply button
// submits it instead.

interface Choice {
  label: string;
  value: string;
}

interface AutoSubmitSelectProps {
  name: string;
  value: string;
  /** The empty choice, which removes the filter. */
  placeholder: string;
  /** What choosing does, for a screen reader to say before it happens. */
  hint: string;
  choices: Choice[];
}

export const AutoSubmitSelect = clientEntry(
  import.meta.url,
  function AutoSubmitSelect(handle: Handle<AutoSubmitSelectProps>) {
    const choose = onChoice((select) => select.form?.requestSubmit());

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
