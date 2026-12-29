import { css, unsafeHTML, type Handle, type RemixNode } from 'remix/component';

import { inLocale, LANGUAGE_NAMES, LOCALES, withoutLocale } from '#/lib/locales.ts';
import { sanitizeInlineHTML } from '#/lib/sanitize.ts';

import { getApp } from './app-context.tsx';
import { LanguageMenu } from './language-menu.tsx';
import { Link } from './link.tsx';
import { MobileMenu } from './mobile-menu.tsx';
import { NavLink, type SiteLink } from './nav-link.tsx';
import { NavMenu } from './nav-menu.tsx';
import { placesLinks } from './places/nav.tsx';
import { DarkMode } from './public/dark-mode.tsx';
import { colorTransition, lg, md, skipLink, text } from './public/styles.ts';
import { SearchIcon } from './search-icon.tsx';
import { SocialIcons } from './social-icons.tsx';

const centered = {
  marginInline: 'auto',
  maxWidth: '80rem',
  paddingInline: '1.5rem',
};

// The site's name in its title type. It's its full size from 30rem up, and below that as much of
// the width as leaves room for the menu's button, so a phone doesn't wrap it out of the header.
const logo = css({
  fontFamily: 'var(--font-title)',
  fontSize: 'clamp(1.25rem, 7.5vw, 2.25rem)',
  lineHeight: 'calc(2.5 / 2.25)',
  fontWeight: 900,
  letterSpacing: '-0.025em',
  textTransform: 'uppercase',
  whiteSpace: 'nowrap',
});

// The way to the search page, beside the languages and the color scheme. A phone's is in its menu.
const searchLink = css({
  display: 'none',
  // More to press than the icon, without moving it
  margin: '-0.25rem',
  padding: '0.25rem',
  color: 'var(--muted)',
  ...colorTransition,
  '&:hover, &[aria-current]': { color: 'var(--pink-text)' },
  [lg]: { display: 'block' },
});

const showsPattern = /^\/(shows|venue|artist)/;

/** Whether a page is in a nav link's section. Both paths are without their language. */
function isActive(path: string, pathname: string) {
  if (path === '/shows' && showsPattern.test(pathname)) {
    return true;
  }
  if (path === pathname) {
    return true;
  }
  if (path === '/') {
    return false;
  }
  const initial = `/${pathname.split('/')[1]}`;
  if (initial === '/') {
    return false;
  }
  return path.indexOf(initial) === 0;
}

/** The bare page frame, for the error page: the site's name over what went wrong. */
export function Wrapper(handle: Handle<{ children?: RemixNode }>) {
  const { t, root, pages } = getApp(handle);

  return () => (
    <div
      mix={css({
        display: 'flex',
        minHeight: '100%',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '1rem 1.5rem 2rem',
      })}
    >
      <Link href={pages.home.href()} mix={logo}>
        {root.siteSettings?.siteTitle || t('title')}
      </Link>
      <main mix={css({ display: 'grid', flexGrow: 1, width: '100%', placeItems: 'center' })}>
        {handle.props.children}
      </main>
    </div>
  );
}

/** The site frame: header, nav, footer. */
export function Layout(handle: Handle<{ children?: RemixNode }>) {
  const { t, root, pathname, search = '', locale, pages } = getApp(handle);

  return () => {
    const { siteSettings } = root;
    const path = withoutLocale(pathname);
    const link = (href: string, label: string) => ({
      href,
      label,
      current: isActive(withoutLocale(href), path),
    });
    const section = (id: string, label: string, links: SiteLink[]) => ({
      id,
      label,
      links,
      current: links.some(({ current }) => current),
    });
    const links = [
      link(pages.home.href(), t('nav.home')),
      section('music-menu', t('nav.music'), [
        link(pages.podcast.index.href(), t('nav.podcast')),
        link(pages.shows.index.href(), t('nav.shows')),
        link(pages.videos.href(), t('nav.videos')),
      ]),
      section('places-menu', t('nav.places'), placesLinks({ t, pathname, pages })),
    ];
    const searching = {
      href: pages.search.href(),
      label: t('nav.search'),
      current: path === '/search',
    };
    // Both menus offer the same page in each language.
    const languages = LOCALES.map((language) => ({
      href: `${inLocale(pathname, language)}${search}`,
      locale: language,
      label: LANGUAGE_NAMES[language],
      current: language === locale,
    }));
    const siteTitle = siteSettings?.siteTitle || t('title');

    return (
      <div
        mix={css({
          display: 'flex',
          minHeight: '100%',
          flexDirection: 'column',
        })}
      >
        <a href="#main" mix={skipLink}>
          {t('nav.skip')}
        </a>
        <header
          mix={css({
            position: 'sticky',
            top: 0,
            zIndex: 40,
            borderBottom:
              '1px solid light-dark(oklch(92.2% 0 none / 0.6), rgb(255 255 255 / 0.05))',
            backgroundColor: 'light-dark(rgb(255 255 255 / 0.8), rgb(10 10 10 / 0.8))',
            backdropFilter: 'blur(24px)',
          })}
        >
          <div
            mix={css({
              ...centered,
              display: 'flex',
              height: '4rem',
              alignItems: 'center',
              justifyContent: 'space-between',
            })}
          >
            <Link href={pages.home.href()} mix={logo}>
              {siteTitle}
            </Link>

            <nav
              aria-label={t('nav.main')}
              mix={css({
                display: 'none',
                alignItems: 'center',
                gap: '2rem',
                [lg]: { display: 'flex' },
              })}
            >
              {links.map((item) =>
                'links' in item ? (
                  <NavMenu {...item} />
                ) : (
                  <NavLink href={item.href} current={item.current}>
                    {item.label}
                  </NavLink>
                )
              )}
            </nav>

            <div mix={css({ display: 'flex', alignItems: 'center', gap: '1rem' })}>
              <a
                href={searching.href}
                aria-label={searching.label}
                title={searching.label}
                aria-current={searching.current ? 'page' : undefined}
                data-rmx-prefetch="intent"
                mix={searchLink}
              >
                <SearchIcon />
              </a>
              <div mix={css({ display: 'none', [lg]: { display: 'flex' } })}>
                <LanguageMenu languages={languages} />
              </div>
              <div mix={css({ display: 'none', [lg]: { display: 'block' } })}>
                <DarkMode id="dark-mode" label={t('nav.darkMode')} />
              </div>
              <div
                mix={css({
                  display: 'none',
                  alignItems: 'center',
                  gap: '0.75rem',
                  color: 'var(--muted)',
                  [lg]: { display: 'flex' },
                })}
              >
                <SocialIcons />
              </div>
              <MobileMenu links={[...links, searching]} languages={languages} />
            </div>
          </div>
        </header>

        {/* The skip link's target. It takes the focus without a ring: it isn't a control. */}
        <main
          id="main"
          tabIndex={-1}
          mix={css({
            ...centered,
            width: '100%',
            flexGrow: 1,
            paddingBlock: '3rem',
            '&:focus': { outline: 'none' },
          })}
        >
          {handle.props.children}
        </main>

        <footer
          mix={css({
            borderTop: '1px solid light-dark(var(--neutral-200), rgb(255 255 255 / 0.05))',
            backgroundColor: 'light-dark(#fff, var(--surface-dark))',
          })}
        >
          <div
            mix={css({
              ...centered,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1.5rem',
              paddingBlock: '2.5rem',
              [md]: { flexDirection: 'row' },
            })}
          >
            <div
              mix={css({
                // On one line, as the header's is: the copyright beside it wraps instead
                flexShrink: 0,
                fontFamily: 'var(--font-title)',
                ...text['2xl'],
                fontWeight: 700,
                letterSpacing: '-0.025em',
                whiteSpace: 'nowrap',
                // Subtle, while keeping 3:1 large-text contrast in light and dark schemes
                color: 'light-dark(#8c8c8c, rgb(255 255 255 / 0.36))',
              })}
            >
              {siteTitle}
            </div>
            <div
              mix={css({
                display: 'flex',
                flexShrink: 0,
                alignItems: 'center',
                gap: '1.5rem',
                color: 'var(--muted)',
              })}
            >
              <SocialIcons />
            </div>
            <div
              mix={css({
                textAlign: 'center',
                ...text.xs,
                color: 'var(--muted)',
                // The copyright text is HTML from the site settings, cut down to links and text
                '& a': { color: 'var(--pink-text)', textDecoration: 'underline' },
              })}
              innerHTML={unsafeHTML(sanitizeInlineHTML(siteSettings?.copyrightText ?? ''))}
            />
          </div>
        </footer>
      </div>
    );
  };
}
