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
    // What the box was changed to here, shown in place of the row's value until the list brings
    // fresh props from the server
    let checked: boolean | null = null;
    // The save currently in flight, with the row and server value it started from
    let activeSave: { id: string; brought: boolean } | null = null;
    // Distinguishes this entry's own updates from a fresh render driven by client navigation
    let ownUpdate = false;
    const update = () => {
      ownUpdate = true;
      handle.update();
    };

    async function save(input: HTMLInputElement) {
      const { name, id } = handle.props;
      const value = input.checked;
      const request = { id, brought: handle.props.checked };
      // Shows the new value while it saves, and goes back if the save fails
      checked = value;
      activeSave = request;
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
        // Unless the list has moved on to another row or fresh value since
        if (activeSave === request) {
          checked = !value;
        }
        console.error(error);
      } finally {
        if (activeSave === request) {
          activeSave = null;
          update();
        }
      }
    }

    return () => {
      const { id, label } = handle.props;
      const fromOwnUpdate = ownUpdate;
      ownUpdate = false;
      // Client navigation keeps this entry while the list changes under it. A fresh render from
      // the list replaces what was toggled here, unless a save for this exact row and starting
      // value is still in flight.
      const movedOn =
        activeSave !== null &&
        (activeSave.id !== id || activeSave.brought !== handle.props.checked);
      if (movedOn || (!fromOwnUpdate && activeSave === null)) {
        checked = null;
        activeSave = null;
      }
      return (
        <input
          type="checkbox"
          checked={checked ?? handle.props.checked}
          disabled={activeSave !== null}
          aria-label={label}
          mix={[checkbox, on('change', (event) => void save(event.currentTarget))]}
        />
      );
    };
  }
);
