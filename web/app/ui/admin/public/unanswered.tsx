import { clientEntry, css, on, type Handle } from 'remix/component';

import { unanswered } from '#/actions/public/failed-navigation.ts';
import { colorTransition, text } from '#/ui/public/styles.ts';

import { Icon } from './icon.tsx';

interface UnansweredProps {
  /** What it says when a post got no answer. */
  says: string;
  /** The close button's name. */
  dismiss: string;
}

// Over the top of the window, wherever the page is scrolled to: a page that stayed as it was
// isn't scrolled to a message at its top. Not over the bottom, where the button that was just
// pressed is, to press again.
const place = css({
  position: 'fixed',
  insetInline: '1rem',
  top: '1rem',
  zIndex: 60,
  display: 'flex',
  justifyContent: 'center',
  pointerEvents: 'none',
});

// As the page's own alerts look
const notice = css({
  display: 'flex',
  maxWidth: '42rem',
  alignItems: 'flex-start',
  gap: '0.5rem',
  borderLeft: '4px solid var(--red-600)',
  backgroundColor: 'var(--red-50)',
  padding: '0.75rem 0.5rem 0.75rem 1rem',
  ...text.sm,
  color: 'var(--red-900)',
  boxShadow: 'var(--shadow-lg)',
  pointerEvents: 'auto',
});

const close = css({
  margin: '-0.25rem 0',
  cursor: 'pointer',
  padding: '0.375rem',
  color: 'var(--red-900)',
  opacity: 0.6,
  ...colorTransition,
  '&:hover': { opacity: 1 },
});

/**
 * Says that a form's post got no answer to show: it never reached the server, or the server
 * failed without a page for it. Remix's navigation leaves the page as it was then, with what was
 * entered, and this is all that says anything happened. It goes when the next navigation starts,
 * or when it's dismissed.
 */
export const Unanswered = clientEntry(
  import.meta.url,
  function Unanswered(handle: Handle<UnansweredProps>) {
    let showing = false;
    const show = (value: boolean) => {
      if (showing !== value) {
        showing = value;
        handle.update();
      }
    };

    // Once it's in the browser: the server has no window to listen on
    handle.queueTask(() => {
      window.addEventListener(
        'rmx:navigation',
        async (event) => {
          show(false);
          try {
            await event.finished;
          } catch {
            if (unanswered(event)) {
              show(true);
            }
          }
        },
        { signal: handle.signal }
      );
    });

    return () => (
      <div mix={place}>
        {showing && (
          <div mix={notice}>
            <p role="alert">{handle.props.says}</p>
            <button
              type="button"
              aria-label={handle.props.dismiss}
              mix={[close, on('click', () => show(false))]}
            >
              <Icon name="close" size="1rem" />
            </button>
          </div>
        )}
      </div>
    );
  }
);
