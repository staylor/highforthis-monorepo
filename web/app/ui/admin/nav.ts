import type { RoutePattern } from 'remix/route-pattern';
import { createMatcher, type Matcher } from 'remix/route-pattern/match';

import { routes } from '#/routes.ts';

import type { IconName } from './public/icon.tsx';

interface NavItem {
  href: string;
  label: string;
}

interface NavPage extends NavItem {
  matcher: Matcher;
}

export interface NavSection extends NavItem {
  icon: IconName;
  /** Opens the public site in a new tab, so it has no href of its own. */
  site?: boolean;
  /** Signs out: a button that posts to the href, since a link elsewhere mustn't sign you out. */
  signOut?: boolean;
  pages?: NavPage[];
}

const admin = routes.admin;

interface PageRoute {
  href(): string;
  pattern: RoutePattern;
}

const navPage = (route: PageRoute, label: string): NavPage => ({
  href: route.href(),
  label,
  matcher: createMatcher(route.pattern),
});

/** A section's list and its add page. */
const listAndAdd = (
  section: { list: { index: PageRoute }; add: { index: PageRoute } },
  all: string,
  add = 'nav.addNew'
): NavPage[] => [navPage(section.list.index, all), navPage(section.add.index, add)];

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
        navPage(admin.media.list.index, 'media.all'),
        navPage(admin.media.upload, 'media.upload'),
        navPage(admin.media.albumCovers.index, 'media.albumCovers.heading'),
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
        navPage(admin.shows.bulk.index, 'shows.bulk.nav'),
        navPage(admin.shows.listings.index, 'shows.listings.nav'),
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
    {
      href: admin.establishments.list.index.href(),
      label: 'establishments.heading',
      icon: 'establishment',
      pages: [
        ...listAndAdd(admin.establishments, 'establishments.all'),
        navPage(admin.establishments.cuisines.list.index, 'cuisines.heading'),
        navPage(admin.establishments.neighborhoods.list.index, 'neighborhoods.heading'),
      ],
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
        navPage(admin.settings.site.index, 'settings.site.label'),
        navPage(admin.settings.media.index, 'settings.media.label'),
        navPage(admin.settings.podcast.index, 'settings.podcast.label'),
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

/** Whether a URL is one of a page's: its route can have more than its link's, such as a venue's listings. */
export function isPageCurrent(page: NavPage, url: URL): boolean {
  return page.matcher.match(url) !== null;
}
