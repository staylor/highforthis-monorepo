import { clientEntry, on, type Handle } from 'remix/component';

import { checkbox } from './styles.ts';

// Saves as soon as it changes, posting `name` as the intent, the row's ID, and `name` as true or
// false to the list's action. The action answers 204 when it saved, and the box goes back if it
// didn't. Without JavaScript the box can't save.

interface InlineToggleProps {
  /** The field it saves, such as `excludeFromSearch`. */
  name: string;
  id: string;
  checked: boolean;
  label: string;
}

export const InlineToggle = clientEntry(
  import.meta.url,
  function InlineToggle(handle: Handle<InlineToggleProps>) {
    // What the box was changed to here, which it shows in place of the row's value, and the row
    // and value the list had brought when it was changed
    let checked: boolean | null = null;
    let brought: Pick<InlineToggleProps, 'id' | 'checked'> | null = null;
    let saving = false;

    async function save(input: HTMLInputElement) {
      const { name, id } = handle.props;
      const value = input.checked;
      // Shows the new value while it saves, and goes back if the save fails
      checked = value;
      brought ??= { id, checked: handle.props.checked };
      saving = true;
      handle.update();
      const body = new URLSearchParams({ intent: name, id, [name]: String(value) });
      try {
        // The action redirects when it doesn't answer 204, which this doesn't need to follow
        const response = await fetch(window.location.href, {
          method: 'POST',
          body,
          redirect: 'manual',
        });
        if (response.status !== 204) {
          throw new Error(`Saving ${name} got ${response.status || response.type}`);
        }
      } catch (error) {
        // Unless the list has brought something else since
        if (brought) {
          checked = !value;
        }
        console.error(error);
      } finally {
        saving = false;
        handle.update();
      }
    }

    return () => {
      const { id, label } = handle.props;
      // Client navigation keeps this entry while the list changes under it. What the box was
      // changed to stands only until the list brings something else: another row, or this row
      // with another value, shows its own.
      if (brought && (brought.id !== id || brought.checked !== handle.props.checked)) {
        checked = null;
        brought = null;
      }
      return (
        <input
          type="checkbox"
          checked={checked ?? handle.props.checked}
          disabled={saving}
          aria-label={label}
          mix={[checkbox, on('change', (event) => void save(event.currentTarget))]}
        />
      );
    };
  }
);
