import { css, type Handle } from 'remix/component';

import { getApp } from './app-context.tsx';
import { menuChoice, menuPanel } from './menu-panel.ts';
import { navLink, type SiteLink } from './nav-link.tsx';

/** A part of the site with a menu of its pages */
export interface NavSection {
  id: string;
  label: string;
  /** Whether the page is in it */
  current: boolean;
  links: SiteLink[];
}

const trigger = css({
  ...navLink,
  display: 'flex',
  alignItems: 'center',
  gap: '0.25rem',
  // More to press than the word, without moving it
  margin: '-0.375rem',
  padding: '0.375rem',
  cursor: 'pointer',
  '&:has(+ :popover-open):not([aria-current])': { color: 'light-dark(var(--neutral-900), #fff)' },
  '& svg': { width: '0.875rem', height: '0.875rem', transition: 'rotate 150ms var(--ease)' },
  '&:has(+ :popover-open) svg': { rotate: '180deg' },
});

const row = css({
  ...menuChoice,
  letterSpacing: '0.025em',
  textTransform: 'uppercase',
  '&[aria-current]': navLink['&[aria-current]'],
});

/**
 * A section in the header, which opens a list of its pages. Like the choice of language, the list
 * is the browser's popover, so with no script it opens from the button, closes on Escape or a click
 * elsewhere, and leaves the keyboard where it was. On a phone the menu has the pages itself.
 */
export function NavMenu(handle: Handle<NavSection>) {
  const { pathname, search = '' } = getApp(handle);

  return () => {
    const { id, label, current, links } = handle.props;
    const anchor = `--${id}`;
    return (
      <div>
        <button
          type="button"
          popovertarget={id}
          aria-current={current ? 'true' : undefined}
          style={{ anchorName: anchor }}
          mix={trigger}
        >
          {label}
          <svg
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-width={2.5}
            stroke-linecap="round"
            stroke-linejoin="round"
            viewBox="0 0 24 24"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        {/* Keyed by the page, so that it's closed on each, as the list of languages is */}
        <ul
          id={id}
          popover="auto"
          data-rmx-key={`${pathname}${search}`}
          mix={css({
            ...menuPanel(anchor, 'start', '4.5rem auto auto 50%'),
            minWidth: '10rem',
            padding: '0.375rem',
          })}
        >
          {links.map((link) => (
            <li>
              <a
                href={link.href}
                aria-current={link.current ? 'page' : undefined}
                data-rmx-prefetch="intent"
                mix={row}
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    );
  };
}
