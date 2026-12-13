import { css, type Handle, type RemixNode } from 'remix/component';

import { colorTransition, text } from './styles.ts';

const navLinkStyle = css({
  ...text.sm,
  fontWeight: 500,
  letterSpacing: '0.025em',
  textTransform: 'uppercase',
  ...colorTransition,
  color: 'var(--muted)',
  '&:hover': { color: 'light-dark(var(--neutral-900), #fff)' },
  '&[aria-current="page"]': { color: 'var(--pink-text)' },
});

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

/** A link to the page in another language, which says the language's own name for itself. */
export function LanguageLink(handle: Handle<{ href: string; locale: string; label: string }>) {
  return () => {
    const { href, locale, label } = handle.props;
    return (
      <a href={href} lang={locale} hrefLang={locale} mix={navLinkStyle}>
        {label}
      </a>
    );
  };
}
