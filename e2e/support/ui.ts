import { expect, type Locator, type Page } from '@playwright/test';

// Locators by what a person sees, for the places the admin's markup doesn't name things.

/**
 * A form control on the page (outside the navigation) by its visible label. The admin's forms
 * show labels as text above the control instead of <label> elements, so when no control is
 * labelled, this takes the control in the innermost block that holds the label text.
 */
export function field(page: Page, label: string): Locator {
  const main = page.getByRole('main');
  const block = main
    .locator('div')
    .filter({ has: page.getByText(label, { exact: true }) })
    .last();
  const control = block.locator('input:not([type="hidden"]), select, textarea').first();
  return main.getByLabel(label, { exact: true }).or(control).first();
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
