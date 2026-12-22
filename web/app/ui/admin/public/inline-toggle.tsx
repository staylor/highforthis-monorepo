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
    // What the box was changed to here, shown in place of the row's value until the list brings it
    // again. A list with other rows has a new table, so this one's row never changes.
    let checked: boolean | null = null;
    let saving = false;
    // Tells this entry's own updates from the list's, as when client navigation shows it again
    let ownUpdate = false;
    const update = () => {
      ownUpdate = true;
      handle.update();
    };

    async function save(input: HTMLInputElement) {
      const { name, id } = handle.props;
      const value = input.checked;
      // Shows the new value while it saves, and goes back if the save fails
      checked = value;
      saving = true;
      update();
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
        checked = !value;
        console.error(error);
      }
      saving = false;
      update();
    }

    return () => {
      if (!ownUpdate && !saving) {
        checked = null;
      }
      ownUpdate = false;
      return (
        <input
          type="checkbox"
          checked={checked ?? handle.props.checked}
          disabled={saving}
          aria-label={handle.props.label}
          mix={[checkbox, on('change', (event) => void save(event.currentTarget))]}
        />
      );
    };
  }
);
