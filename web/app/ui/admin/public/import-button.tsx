import { clientEntry, css, on, type Handle } from 'remix/component';

import { merge } from '#/ui/public/styles.ts';

import { button, disabledFades } from './styles.ts';

interface ImportButtonProps {
  label: string;
  /** What it says from when it's pressed until the page answers. */
  importing: string;
}

/**
 * A button that posts intent=import to its page, and can't be pressed again until the import is
 * done, which takes a few seconds. Without JavaScript it only submits.
 */
export const ImportButton = clientEntry(
  import.meta.url,
  function ImportButton(handle: Handle<ImportButtonProps>) {
    let submitting = false;

    return () => (
      <form
        method="post"
        mix={[
          css({ display: 'inline-block', marginBottom: '1rem' }),
          on('rmx:navigation', async (event, signal) => {
            submitting = true;
            handle.update();
            try {
              await event.finished;
            } catch {
              // The page says that it got no answer
            }
            if (signal.aborted) {
              return;
            }
            submitting = false;
            handle.update();
          }),
        ]}
      >
        <input type="hidden" name="intent" value="import" />
        <button type="submit" disabled={submitting} mix={css(merge(button(), disabledFades))}>
          {submitting ? handle.props.importing : handle.props.label}
        </button>
      </form>
    );
  }
);
