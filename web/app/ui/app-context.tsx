import type { Handle, RemixNode } from 'remix/component';

import type { RootData } from '#/actions/render-page.tsx';
import type { SiteTFunction } from '#/lib/i18n.ts';
import type { Locale } from '#/lib/locales.ts';
import type { Pages } from '#/routes.ts';

export interface AppValue {
  t: SiteTFunction;
  /** The language the page is in, for its dates and numbers. */
  locale: Locale;
  /** The pages in that language, which the page's links go to. */
  pages: Pages;
  root: RootData;
  pathname: string;
  search?: string;
}

/**
 * What every component can read during server rendering: the page's language, with its
 * translations and its pages, the site's settings and the page's path. Client entries hydrate on
 * their own and can't read it, so they receive what they need as props.
 */
export function AppProvider(handle: Handle<{ value: AppValue; children?: RemixNode }, AppValue>) {
  handle.context.set(handle.props.value);
  return () => handle.props.children;
}

export function getApp(handle: Handle<any>): AppValue {
  return handle.context.get(AppProvider);
}
