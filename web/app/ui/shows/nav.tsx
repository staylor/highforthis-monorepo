import type { Handle } from 'remix/component';

import { getApp } from '#/ui/app-context.tsx';
import { Tabs } from '#/ui/tabs.tsx';

/**
 * The shows' pages: what's coming up, as a list, a calendar and a map, what we've been to, and who
 * and where we've seen most.
 */
export function ShowsNav(handle: Handle) {
  const { t, pathname, pages } = getApp(handle);

  return () => {
    const list = pages.shows.index.href();
    const calendar = pages.shows.calendar.href();
    const map = pages.shows.map.href();
    const history = pages.shows.history.href();
    const [artistStats, venueStats] = (['artist', 'venue'] as const).map((entity) =>
      pages.shows.stats.href({ entity })
    );
    const tabs = [
      { href: list, label: t('shows.nav.list'), current: pathname === list },
      { href: calendar, label: t('shows.nav.calendar'), current: pathname.startsWith(calendar) },
      { href: map, label: t('shows.nav.map'), current: pathname === map },
      { href: history, label: t('shows.nav.history'), current: pathname.startsWith(history) },
      {
        href: artistStats,
        label: t('shows.nav.stats'),
        current: pathname === artistStats || pathname === venueStats,
      },
    ];
    return <Tabs label={t('shows.nav.label')} tabs={tabs} />;
  };
}
