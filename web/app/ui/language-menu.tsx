import { css, type Handle } from 'remix/component';

import { getApp } from './app-context.tsx';
import { GlobeIcon } from './globe-icon.tsx';
import { menuChoice, menuPanel, menuRow } from './menu-panel.ts';
import type { LanguageChoice } from './nav-link.tsx';
import { colorTransition } from './public/styles.ts';

const ID = 'languages';
const ANCHOR = '--languages';

const other = css(menuChoice);
const current = css({ ...menuRow, color: 'var(--pink-text)' });

/**
 * The header's choice of language: a globe that opens a list of the languages, each under its own
 * name for itself and each a link to the page in it, but the one the page is in. The list is the
 * browser's popover, so with no script it opens from the button, closes on Escape or a click
 * elsewhere, and leaves the keyboard where it was.
 */
export function LanguageMenu(handle: Handle<{ languages: LanguageChoice[] }>) {
  const { t, pathname, search = '' } = getApp(handle);

  return () => (
    <>
      <button
        type="button"
        popovertarget={ID}
        aria-label={t('nav.language')}
        title={t('nav.language')}
        mix={css({
          display: 'flex',
          // More to press than the icon, without moving it
          margin: '-0.25rem',
          padding: '0.25rem',
          cursor: 'pointer',
          color: 'var(--muted)',
          anchorName: ANCHOR,
          ...colorTransition,
          '&:hover, &:has(+ :popover-open)': { color: 'var(--pink-text)' },
        })}
      >
        <GlobeIcon />
      </button>
      {/*
        Keyed by the page, the list is a new one, closed, on each: navigation would keep one
        that's open as it is, over the page in the language that was chosen.
      */}
      <ul
        id={ID}
        popover="auto"
        data-rmx-key={`${pathname}${search}`}
        mix={css({
          // Its right edge is in line with its button's, or the page's width without anchors
          ...menuPanel(ANCHOR, 'end', '4.5rem max(1.5rem, calc(50vw - 38.5rem)) auto auto'),
          minWidth: '10rem',
          padding: '0.375rem',
        })}
      >
        {handle.props.languages.map(({ locale: language, current: selected, label, href }) => (
          <li>
            {selected ? (
              <span lang={language} aria-current="true" mix={current}>
                {label}
                <svg
                  aria-hidden="true"
                  mix={css({ width: '1rem', height: '1rem' })}
                  fill="none"
                  stroke="currentColor"
                  stroke-width={2}
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  viewBox="0 0 24 24"
                >
                  <path d="M5 13l4 4L19 7" />
                </svg>
              </span>
            ) : (
              <a href={href} lang={language} hrefLang={language} mix={other}>
                {label}
              </a>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
