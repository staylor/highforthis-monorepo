/** Where a page's title goes for a screen reader to say. The document renders it empty. */
export const ANNOUNCER_ID = 'announcer';

/**
 * Says the new page's title after each navigation in place. A screen reader says the title of a
 * page the browser loads, but Remix renders the next page into this document, which says nothing.
 */
export function announcePages(navigation: EventTarget | undefined, page: Document = document) {
  // A link to somewhere on this page, as the skip link is, leaves the page as it was
  let withinPage = false;
  let said = '';
  navigation?.addEventListener('navigate', (event) => {
    withinPage = 'hashChange' in event && event.hashChange === true;
  });
  navigation?.addEventListener('navigatesuccess', () => {
    const region = page.getElementById(ANNOUNCER_ID);
    if (!region || withinPage) {
      return;
    }
    // Only a change is sure to be said, and two pages can have the same title: a second page of
    // videos has the first's. So the same title twice in a row differs by a space at its end.
    said = said === page.title ? `${page.title} ` : page.title;
    region.textContent = said;
  });
}
