import { css, type Handle } from 'remix/component';

import type { SiteLink } from './nav-link.tsx';
import { colorTransition, text } from './public/styles.ts';

// A tab bar: the links sit on a line, and the page that's open underlines its own in pink
const bar = css({
  display: 'flex',
  flexWrap: 'wrap',
  gap: '0.75rem 1.5rem',
  // Five tabs are on one line on a phone, in English
  '@media (width < 30rem)': { columnGap: '1.25rem' },
  '@media (width < 24rem)': { columnGap: '0.75rem' },
  borderBottom: '1px solid light-dark(var(--neutral-200), rgb(255 255 255 / 0.08))',
});

// Set like the header's links, which these are a level under
const tab = css({
  marginBottom: -1,
  borderBottom: '2px solid transparent',
  paddingBottom: '0.625rem',
  ...text.sm,
  fontWeight: 500,
  letterSpacing: '0.025em',
  textTransform: 'uppercase',
  '@media (width < 24rem)': { ...text.xs, letterSpacing: 0 },
  '@media (forced-colors: active)': { borderBottomStyle: 'none' },
  color: 'var(--muted)',
  ...colorTransition,
  '&:hover': { color: 'light-dark(var(--neutral-900), #fff)' },
  '&[aria-current="page"]': {
    borderBottomColor: 'var(--pink)',
    color: 'var(--pink-text)',
    '@media (forced-colors: active)': {
      borderBottomStyle: 'solid',
      borderBottomColor: 'Highlight',
    },
  },
});

/** The pages of a section, under its title */
export function Tabs(handle: Handle<{ label: string; tabs: SiteLink[] }>) {
  return () => (
    <nav aria-label={handle.props.label} mix={bar}>
      {handle.props.tabs.map(({ href, label, current }) => (
        <a
          href={href}
          aria-current={current ? 'page' : undefined}
          data-rmx-prefetch="intent"
          mix={tab}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
