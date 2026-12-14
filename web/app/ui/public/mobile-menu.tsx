import { clientEntry, css, on, ref, type Handle } from 'remix/component';

import { DarkMode } from './dark-mode.tsx';
import { GlobeIcon } from './globe-icon.tsx';
import { LanguageLink, NavLink, type LanguageChoice } from './nav-link.tsx';
import { lg } from './styles.ts';

interface MobileMenuProps {
  pathname: string;
  /** The site's pages, as the header lists them on wider screens. */
  links: { href: string; label: string; current: boolean }[];
  /** The page in each language, as the header's globe lists them on wider screens. */
  languages: LanguageChoice[];
  /** `nav` names the menu's links, as the header's are named on wider screens. */
  labels: Record<'menu' | 'nav' | 'language' | 'darkMode', string>;
}

/**
 * The mobile menu toggle and overlay. Client navigation reconciles this entry in place and
 * keeps its state, so it closes itself when the pathname prop changes. Escape closes it too, and
 * leaves the keyboard on its button.
 */
export const MobileMenu = clientEntry(
  import.meta.url,
  function MobileMenu(handle: Handle<MobileMenuProps>) {
    let isOpen = false;
    let lastPathname = handle.props.pathname;
    let toggle: HTMLButtonElement | undefined;

    const closeOnEscape = async (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isOpen) {
        isOpen = false;
        await handle.update();
        toggle?.focus();
      }
    };

    return () => {
      const { pathname, links, languages, labels } = handle.props;
      if (pathname !== lastPathname) {
        lastPathname = pathname;
        isOpen = false;
      }

      return (
        <>
          <button
            type="button"
            aria-label={labels.menu}
            aria-expanded={isOpen}
            mix={[
              css({
                display: 'flex',
                alignItems: 'center',
                // More to press than the icon, without moving it
                margin: '-0.625rem',
                padding: '0.625rem',
                cursor: 'pointer',
                [lg]: { display: 'none' },
              }),
              ref((node: HTMLButtonElement) => (toggle = node)),
              on('click', () => {
                isOpen = !isOpen;
                handle.update();
              }),
              on('keydown', (event) => closeOnEscape(event)),
            ]}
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
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width={2}
                d={isOpen ? 'M6 18L18 6M6 6l12 12' : 'M4 6h16M4 12h16M4 18h16'}
              />
            </svg>
          </button>
          {isOpen && (
            <nav
              aria-label={labels.nav}
              mix={[
                css({
                  position: 'absolute',
                  top: '100%',
                  right: '1rem',
                  zIndex: 50,
                  width: 'min(14rem, calc(100vw - 2rem))',
                  maxHeight: 'calc(100dvh - 4rem)',
                  overflowY: 'auto',
                  borderRadius: '0.75rem',
                  border: '1px solid light-dark(var(--neutral-200), rgb(255 255 255 / 0.1))',
                  backgroundColor: 'light-dark(#fff, var(--surface-dark))',
                  boxShadow: 'var(--shadow-lg)',
                  padding: '1.25rem',
                  [lg]: { display: 'none' },
                }),
                on('keydown', (event) => closeOnEscape(event)),
              ]}
            >
              <div
                mix={css({
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                })}
              >
                {links.map(({ href, label, current }) => (
                  <NavLink href={href} current={current}>
                    {label}
                  </NavLink>
                ))}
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
                    aria-label={labels.language}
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
                  <DarkMode id="dark-mode-mobile" label={labels.darkMode} />
                </div>
              </div>
            </nav>
          )}
        </>
      );
    };
  }
);
