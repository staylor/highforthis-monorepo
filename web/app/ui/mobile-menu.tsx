import { css, type Handle } from 'remix/component';

import { getApp } from './app-context.tsx';
import { GlobeIcon } from './globe-icon.tsx';
import { menuPanel } from './menu-panel.ts';
import { LanguageLink, NavLink, type LanguageChoice, type SiteLink } from './nav-link.tsx';
import type { NavSection } from './nav-menu.tsx';
import { DarkMode } from './public/dark-mode.tsx';
import { label as sectionLabel, lg } from './public/styles.ts';

const ID = 'mobile-menu';
const ANCHOR = '--mobile-menu';

interface MobileMenuProps {
  /** The site's pages, as the header lists them on wider screens. */
  links: (SiteLink | NavSection)[];
  /** The page in each language, as the header's globe lists them on wider screens. */
  languages: LanguageChoice[];
}

// A section's pages, all there to see, under its name and beside a line
const section = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '0.875rem',
  marginTop: '0.75rem',
  borderLeft: '1px solid light-dark(var(--neutral-200), rgb(255 255 255 / 0.1))',
  paddingLeft: '0.875rem',
});

/**
 * The phone's menu button and panel. Like the header's language list, the panel is a native
 * popover, so with no script it opens before hydration, closes on Escape or a click elsewhere and
 * returns focus to its button, and starts closed on each page across client navigation.
 */
export function MobileMenu(handle: Handle<MobileMenuProps>) {
  const { t, pathname, search = '' } = getApp(handle);

  return () => {
    const { links, languages } = handle.props;

    return (
      <>
        <button
          type="button"
          popovertarget={ID}
          aria-label={t('nav.menu')}
          mix={css({
            display: 'flex',
            alignItems: 'center',
            // More to press than the icon, without moving it
            margin: '-0.625rem',
            padding: '0.625rem',
            cursor: 'pointer',
            anchorName: ANCHOR,
            [lg]: { display: 'none' },
            '& .close': { display: 'none' },
            '&:has(+ :popover-open) .open': { display: 'none' },
            '&:has(+ :popover-open) .close': { display: 'inline' },
          })}
        >
          <svg
            aria-hidden="true"
            mix={css({
              width: '1.5rem',
              height: '1.5rem',
              color: 'light-dark(var(--neutral-700), #fff)',
            })}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              class="open"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width={2}
              d="M4 6h16M4 12h16M4 18h16"
            />
            <path
              class="close"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width={2}
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
        <nav
          id={ID}
          popover="auto"
          aria-label={t('nav.main')}
          data-rmx-key={`${pathname}${search}`}
          mix={css({
            ...menuPanel(ANCHOR, 'end', '4.5rem 1rem auto auto'),
            width: 'min(14rem, calc(100vw - 2rem))',
            padding: '1.25rem',
            [lg]: { display: 'none' },
          })}
        >
          <div
            mix={css({
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
            })}
          >
            {links.map((item) =>
              'links' in item ? (
                <div role="group" aria-label={item.label}>
                  <p mix={css(sectionLabel)}>{item.label}</p>
                  <ul mix={section}>
                    {item.links.map((link) => (
                      <li mix={css({ display: 'flex' })}>
                        <NavLink href={link.href} current={link.current}>
                          {link.label}
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <NavLink href={item.href} current={item.current}>
                  {item.label}
                </NavLink>
              )
            )}
            <div
              mix={css({
                display: 'flex',
                gap: '0.75rem',
                borderTop: '1px solid light-dark(var(--neutral-200), rgb(255 255 255 / 0.1))',
                paddingTop: '1rem',
                color: 'var(--muted)',
              })}
            >
              <GlobeIcon />
              <ul
                aria-label={t('nav.language')}
                mix={css({ display: 'flex', flexDirection: 'column', gap: '1rem' })}
              >
                {languages.map((language) => (
                  <li mix={css({ display: 'flex' })}>
                    <LanguageLink {...language} />
                  </li>
                ))}
              </ul>
            </div>
            <div mix={css({ marginTop: '0.5rem' })}>
              <DarkMode id="dark-mode-mobile" label={t('nav.darkMode')} />
            </div>
          </div>
        </nav>
      </>
    );
  };
}
