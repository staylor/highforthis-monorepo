import { css, type Handle, type RemixNode } from 'remix/component';

import { colorTransition, text, type Styles } from './public/styles.ts';

/** How the header's links and its menus' buttons look */
export const navLink = {
  ...text.sm,
  fontWeight: 500,
  letterSpacing: '0.025em',
  textTransform: 'uppercase',
  ...colorTransition,
  color: 'var(--muted)',
  '&:hover': { color: 'light-dark(var(--neutral-900), #fff)' },
  // The page the reader is on, or the language it's in
  '&[aria-current]': {
    color: 'var(--pink-text)',
    '@media (forced-colors: active)': {
      textDecoration: 'underline',
      textDecorationThickness: '2px',
      textUnderlineOffset: '0.35em',
    },
  },
} satisfies Styles;

const navLinkStyle = css(navLink);

/** A link to one of the site's pages, and whether it's the page the reader is on */
export interface SiteLink {
  href: string;
  label: string;
  current: boolean;
}

/** A nav link, marked as the current page's when the page is in its section. */
export function NavLink(handle: Handle<{ href: string; current: boolean; children?: RemixNode }>) {
  return () => {
    const { href, current, children } = handle.props;
    return (
      <a
        href={href}
        data-rmx-prefetch="intent"
        aria-current={current ? 'page' : undefined}
        mix={navLinkStyle}
      >
        {children}
      </a>
    );
  };
}

export interface LanguageChoice {
  href: string;
  locale: string;
  label: string;
  current: boolean;
}

/**
 * A language in the phone's menu, under its own name for itself: a link to the page in it, or the
 * name alone when it's the one the page is in.
 */
export function LanguageLink(handle: Handle<LanguageChoice>) {
  return () => {
    const { href, locale, label, current } = handle.props;
    return current ? (
      <span lang={locale} aria-current="true" mix={navLinkStyle}>
        {label}
      </span>
    ) : (
      <a href={href} lang={locale} hrefLang={locale} mix={navLinkStyle}>
        {label}
      </a>
    );
  };
}
