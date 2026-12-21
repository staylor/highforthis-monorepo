import { expect, type Locator, type Page } from '@playwright/test';

// Locators by what a person sees, for the places the admin's markup doesn't name things.

/** A form control on the page (outside the navigation) by its label. */
export function field(page: Page, label: string): Locator {
  return page.getByRole('main').getByLabel(label, { exact: true });
}

/**
 * Searches a list: types into its search box, a GET form, presses Enter once the page has
 * hydrated and waits for the search to reach the URL.
 */
export async function search(page: Page, placeholder: string, text: string) {
  const box = page.getByPlaceholder(placeholder);
  await hydrated(page);
  await box.fill(text);
  await box.press('Enter');
  await expect.poll(() => new URL(page.url()).searchParams.get('search')).toBe(text);
}

/**
 * The cell in a table row under the column with this header. Every cell of the header row counts
 * toward where the column is: the one over the rows' checkboxes heads nothing, so it's a plain cell.
 */
export async function cell(page: Page, row: Locator, header: string): Promise<Locator> {
  const headers = await page.getByRole('table').locator('thead').locator('th, td').allInnerTexts();
  const index = headers.findIndex((text) => text.trim() === header);
  expect(index, `a "${header}" column`).toBeGreaterThanOrEqual(0);
  return row.locator('th, td').nth(index);
}

/**
 * The ID of the item a form just added, from its edit page's URL. Remix shows the page the add
 * redirected to before it replaces the URL, so this waits for the URL to leave the add page.
 */
export async function addedId(page: Page, section: string): Promise<string> {
  const editPage = new RegExp(`/admin/${section}/(?!add(?:[/?]|$))([^/?]+)`);
  await expect(page).toHaveURL(editPage);
  return editPage.exec(page.url())![1];
}

/**
 * Clicks a list row's Delete and answers the browser's "Delete this?" with OK. The question is the
 * button's client entry, so this waits for the page to hydrate.
 */
export async function deleteRow(page: Page, row: Locator) {
  await hydrated(page);
  page.once('dialog', (dialog) => dialog.accept());
  await row.getByRole('button', { name: 'Delete' }).click();
}

/**
 * Waits for the page's client entries to hydrate. Until then their buttons and selects do nothing;
 * text typed, boxes toggled and files chosen are replayed once they hydrate.
 */
export async function hydrated(page: Page) {
  await expect(page.locator('html[data-hydrated]')).toHaveCount(1);
}

/** The shows map's frame, in pixels, at each width of the page (web/app/ui/public/shows-map-pins.ts) */
export const showsMapFrames = {
  small: { width: 312, height: 448 },
  phone: { width: 432, height: 448 },
  tablet: { width: 720, height: 500 },
  desktop: { width: 1232, height: 540 },
};

/** Blank previews of the shows map, at the sizes the server draws, without needing the map's site */
export async function stubShowsPreview(page: Page) {
  await page.route('**/maps/shows/*/*', (route) => {
    const frame = new URL(route.request().url()).pathname.split('/').at(-2);
    const { width, height } = showsMapFrames[frame as keyof typeof showsMapFrames];
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 2}" height="${height * 2}"/>`,
    });
  });
}

/** Stands in for the site the map of the shows comes from, with a map that has nothing on it. */
export async function stubMap(page: Page) {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    new URL(route.request().url()).pathname.startsWith('/styles/')
      ? route.fulfill({
          json: {
            version: 8,
            glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
            sources: {},
            layers: [],
          },
        })
      : route.abort()
  );
}
