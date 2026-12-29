import type { AppValue } from '#/ui/app-context.tsx';
import type { SiteLink } from '#/ui/nav-link.tsx';

/** The places' pages: all of them, and each kind. The header lists them, and each has them as tabs. */
export function placesLinks({
  t,
  pathname,
  pages,
}: Pick<AppValue, 't' | 'pathname' | 'pages'>): SiteLink[] {
  return [
    { href: pages.places.index.href(), label: t('nav.allPlaces') },
    { href: pages.places.eats.href(), label: t('nav.eats') },
    { href: pages.places.drinks.href(), label: t('nav.drinks') },
  ].map((link) => ({ ...link, current: link.href === pathname }));
}
