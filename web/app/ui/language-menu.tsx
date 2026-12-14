import { css, type Handle } from 'remix/component';

import { getApp } from './app-context.tsx';
import { GlobeIcon } from './globe-icon.tsx';
import type { LanguageChoice } from './nav-link.tsx';
import { colorTransition, text, type Styles } from './public/styles.ts';

const ID = 'languages';
const ANCHOR = '--languages';

const row = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '1rem',
  borderRadius: '0.5rem',
  padding: '0.5rem 0.75rem',
  ...text.sm,
  fontWeight: 500,
  whiteSpace: 'nowrap',
} satisfies Styles;

const other = css({
  ...row,
  ...colorTransition,
  '&:hover': { backgroundColor: 'light-dark(var(--neutral-100), rgb(255 255 255 / 0.05))' },
});

const current = css({ ...row, color: 'var(--pink-text)' });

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
          // A popover is centered on the screen until it's told where to go. This one hangs
          // under its button, their right edges in line. A browser that can't tie the two
          // together yet puts it under the header, at the right of the page's width.
          inset: '4.5rem max(1.5rem, calc(50vw - 38.5rem)) auto auto',
          margin: 0,
          '@supports (position-area: block-end)': {
            inset: 'auto',
            marginTop: '0.5rem',
            positionAnchor: ANCHOR,
            positionArea: 'block-end span-inline-start',
            positionTryFallbacks: 'flip-block, flip-inline, flip-block flip-inline',
          },
          minWidth: '10rem',
          maxHeight: 'calc(100dvh - 5rem)',
          overflowY: 'auto',
          borderRadius: '0.75rem',
          border: '1px solid light-dark(var(--neutral-200), rgb(255 255 255 / 0.1))',
          backgroundColor: 'light-dark(#fff, var(--surface-dark))',
          boxShadow: 'var(--shadow-lg)',
          padding: '0.375rem',
          color: 'inherit',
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
