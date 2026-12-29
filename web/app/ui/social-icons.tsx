import { css } from 'remix/component';

import { colorTransition } from './public/styles.ts';

const YOUTUBE_USERNAME = 'highforthisnyc';

const icons = [
  {
    label: 'YouTube',
    url: `https://youtube.com/${YOUTUBE_USERNAME}`,
    path: 'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
  },
];

/** The site's accounts elsewhere, which its structured data lists as the same publisher. */
export const socialUrls = icons.map(({ url }) => url);

// More to press than the icon, without moving it
const iconLink = css({
  margin: '-0.25rem',
  padding: '0.25rem',
  color: 'currentColor',
  ...colorTransition,
  '&:hover': { color: 'var(--pink-text)' },
});

const icon = css({ width: '1.25rem', height: '1.25rem' });

export function SocialIcons() {
  return () =>
    icons.map(({ label, url, path }) => (
      <a mix={iconLink} href={url} target="_blank" rel="noopener noreferrer" aria-label={label}>
        <svg aria-hidden="true" mix={icon} fill="currentColor" viewBox="0 0 24 24">
          <path d={path} />
        </svg>
      </a>
    ));
}
