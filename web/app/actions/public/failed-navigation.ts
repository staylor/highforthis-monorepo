import type { NavigationEvent } from 'remix/component';

import { sentOnTo } from './resolve-frame.ts';

/**
 * Whether a navigation that failed was a form's post with no answer to show: it never reached the
 * server, or the server failed without a page for it. The page stays as it was, with what was
 * entered, since posting again is for the person to decide. The admin's Unanswered says so.
 */
export const unanswered = (event: NavigationEvent) =>
  event.method !== 'get' && sentOnTo(event.formData) === undefined;

/**
 * Loads a page in full when Remix's navigation couldn't show it in place. A navigation that fails
 * leaves the old page showing at the new address, and says nothing. The browser's own load shows
 * what there is: the server's error page, or the browser's when the server can't be reached. A
 * link's address is safe to ask for again, and so is the page a form's post was sent on to.
 *
 * Register before Remix's run() so only the fallback itself bypasses client navigation.
 */
export function loadFailedPages(
  navigation: Pick<Navigation, 'addEventListener' | 'navigate' | 'reload'> | undefined,
  page: Pick<Window, 'addEventListener'> = window
) {
  if (!navigation) return;
  const fallback = Symbol();
  navigation.addEventListener('navigate', (event) => {
    if (event.info === fallback) {
      event.stopImmediatePropagation();
    }
  });
  page.addEventListener('rmx:navigation', (event) => {
    // A navigation that another replaced, or that was stopped, doesn't fail: it finishes aborted
    event.finished.catch(() => {
      const sentOn = sentOnTo(event.formData);
      if (sentOn) {
        navigation.navigate(sentOn, { history: 'replace', info: fallback });
      } else if (event.method === 'get') {
        // The address bar is at the page already
        navigation.reload({ info: fallback });
      }
    });
  });
}
