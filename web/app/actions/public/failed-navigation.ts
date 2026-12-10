import type { NavigationEvent } from 'remix/component';

import { sentOnTo } from './resolve-frame.ts';

/**
 * Whether a navigation that failed was a form's post with no answer to show: it never reached the
 * server, or the server failed without a page for it. The page stays as it was, with what was
 * entered, since posting again is for the person to decide. The admin's Unanswered says so.
 */
export const unanswered = (event: NavigationEvent) =>
  event.method !== 'get' && sentOnTo(event.formData) === undefined;

/** What loading a page in full needs of `window`. */
interface Page {
  addEventListener: Window['addEventListener'];
  location: Pick<Location, 'reload' | 'replace'>;
}

/**
 * Loads a page in full when Remix's navigation couldn't show it in place. A navigation that fails
 * leaves the old page showing at the new address, and says nothing. The browser's own load shows
 * what there is: the server's error page, or the browser's when the server can't be reached. A
 * link's address is safe to ask for again, and so is the page a form's post was sent on to.
 *
 * This goes before Remix's `run()`: Remix takes a load from script for its own, and would fail it
 * the same way, so from the first one on it's kept from hearing of navigations at all.
 */
export function loadFailedPages(navigation: EventTarget | undefined, page: Page = window) {
  let loading = false;
  navigation?.addEventListener('navigate', (event) => {
    if (loading) {
      event.stopImmediatePropagation();
    }
  });
  // Back can bring this page out of the browser's cache as it was left: about to load another
  page.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      loading = false;
    }
  });
  page.addEventListener('rmx:navigation', (event) => {
    // A navigation that another replaced, or that was stopped, doesn't fail: it finishes aborted
    event.finished.catch(() => {
      if (loading || unanswered(event)) {
        return;
      }
      loading = true;
      const sentOn = sentOnTo(event.formData);
      if (sentOn) {
        page.location.replace(sentOn);
      } else {
        // The address bar is at the page already
        page.location.reload();
      }
    });
  });
}
