import { routes } from '#/routes.ts';

import type { IconName } from './public/icon.tsx';

interface NavPage {
  href: string;
  label: string;
}

export interface NavSection extends NavPage {
  icon: IconName;
  /** Opens the public site in a new tab, so it has no href of its own. */
  site?: boolean;
  /** Signs out: a button that posts to the href, since a link elsewhere mustn't sign you out. */
  signOut?: boolean;
  pages?: NavPage[];
}

const admin = routes.admin;

/** A section's list and its add page. */
const listAndAdd = (
  section: { list: { index: { href(): string } }; add: { index: { href(): string } } },
  all: string,
  add = 'nav.addNew'
): NavPage[] => [
  { href: section.list.index.href(), label: all },
  { href: section.add.index.href(), label: add },
];

export const adminNav: NavSection[][] = [
  [
    { href: admin.dashboard.href(), label: 'dashboard.label', icon: 'dashboard' },
    { href: '', label: 'admin.viewSite', icon: 'external', site: true },
    { href: admin.logout.href(), label: 'login.logout', icon: 'logout', signOut: true },
  ],
  [
    {
      href: admin.posts.list.index.href(),
      label: 'posts.heading',
      icon: 'post',
      pages: listAndAdd(admin.posts, 'posts.all'),
    },
    {
      href: admin.media.list.index.href(),
      label: 'media.heading',
      icon: 'media',
      pages: [
        { href: admin.media.list.index.href(), label: 'media.all' },
        { href: admin.media.upload.href(), label: 'media.upload' },
        { href: admin.media.albumCovers.index.href(), label: 'media.albumCovers.heading' },
      ],
    },
  ],
  [
    { href: admin.videos.list.index.href(), label: 'videos.heading', icon: 'video' },
    {
      href: admin.shows.list.index.href(),
      label: 'shows.heading',
      icon: 'calendar',
      pages: [
        ...listAndAdd(admin.shows, 'shows.all'),
        { href: admin.shows.bulk.index.href(), label: 'shows.bulk.nav' },
        { href: admin.shows.listings.index.href(), label: 'shows.listings.nav' },
      ],
    },
    {
      href: admin.podcasts.list.index.href(),
      label: 'podcasts.heading',
      icon: 'podcast',
      pages: listAndAdd(admin.podcasts, 'podcasts.all'),
    },
  ],
  [
    {
      href: admin.artists.list.index.href(),
      label: 'artists.heading',
      icon: 'artist',
      pages: listAndAdd(admin.artists, 'artists.all'),
    },
    {
      href: admin.venues.list.index.href(),
      label: 'venues.heading',
      icon: 'venue',
      pages: listAndAdd(admin.venues, 'venues.all'),
    },
  ],
  [
    {
      href: admin.users.list.index.href(),
      label: 'users.heading',
      icon: 'users',
      pages: listAndAdd(admin.users, 'users.all', 'users.add'),
    },
    { href: admin.passkeys.list.index.href(), label: 'passkeys.heading', icon: 'key' },
    {
      href: admin.settings.site.index.href(),
      label: 'settings.label',
      icon: 'settings',
      pages: [
        { href: admin.settings.site.index.href(), label: 'settings.site.label' },
        { href: admin.settings.media.index.href(), label: 'settings.media.label' },
        { href: admin.settings.podcast.index.href(), label: 'settings.podcast.label' },
      ],
    },
  ],
];

// The part of the admin a path is in: its first segment after /admin, or none for the dashboard
const area = (path: string) => path.split('/')[2];

/** Whether a page is in a section: any page under its part of the admin, such as an edit page. */
export function isSectionActive(section: NavSection, pathname: string): boolean {
  if (section.site || (pathname !== '/admin' && !pathname.startsWith('/admin/'))) {
    return false;
  }
  return area(section.href) === area(pathname);
}
