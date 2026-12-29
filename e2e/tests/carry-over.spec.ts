import { expect, test } from '../support/test.ts';
import { hydrated, search } from '../support/ui.ts';

// Remix's navigation changes the page that's showing into the next one, and an element it keeps
// holds on to what was typed, ticked or chosen in it. So these go from page to page by the links
// and forms on them, as a person does: a page that's loaded afresh never shows any of it.

test('closes the header menu even when its link goes to the current page', async ({ page }) => {
  for (const [width, button] of [
    [1280, 'Places'],
    [390, 'Menu'],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/places');
    await hydrated(page);
    await page.getByRole('button', { name: button, exact: true }).click();
    const link = page.getByRole('banner').getByRole('link', { name: 'All Places' });
    await link.click();
    await expect(link).toBeHidden();
    await expect(page).toHaveURL('/places');
  }
});

test("opens a form with its own values, not the last page's", async ({ page, prefix }) => {
  await page.goto('/admin/settings/site');
  await hydrated(page);
  const main = page.getByRole('main');
  // Typed, and never saved
  const boxes = await main.locator('input[type="text"], textarea').all();
  expect(boxes.length).toBeGreaterThan(0);
  for (const box of boxes) {
    await box.fill(prefix);
  }

  await page.getByRole('complementary').getByRole('link', { name: 'Podcast', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Podcast Settings' })).toBeVisible();
  await hydrated(page);
  const values = await main
    .locator('input:not([type="hidden"]), textarea')
    .evaluateAll((controls) =>
      controls.map((control) => (control as HTMLInputElement | HTMLTextAreaElement).value)
    );
  expect(values.length).toBeGreaterThan(0);
  expect(values.filter((value) => value.includes(prefix))).toEqual([]);
});

test("ticks a list's rows only where they were ticked", async ({ page, prefix, graphql }) => {
  // 25 posts make two pages of 20, the newest first
  const start = Date.UTC(2020, 0, 1);
  const posts: { id: string }[] = [];
  for (let i = 1; i <= 25; i += 1) {
    const number = String(i).padStart(2, '0');
    posts.push(
      await graphql.createPost({ title: `${prefix} Post ${number}`, date: start + i * 60_000 })
    );
  }
  const rows = page.locator('tbody input[type="checkbox"][name="ids"]');
  const ticked = page.locator('tbody input[type="checkbox"][name="ids"]:checked');
  const selectAll = page.getByRole('checkbox', { name: 'Select all' });
  const bulkActions = page.getByRole('combobox', { name: 'Bulk Actions' });
  const apply = page.getByRole('button', { name: 'Apply' });

  await page.goto('/admin/post');
  await search(page, 'Search Posts', prefix);
  await hydrated(page);
  await selectAll.first().check();
  await expect(ticked).toHaveCount(20);

  // The next page of the list has its own rows
  await page.getByRole('link', { name: 'Next page' }).first().click();
  await expect(page.getByText('2 of 2').first()).toBeVisible();
  await hydrated(page);
  await expect(rows).toHaveCount(5);
  await expect(ticked).toHaveCount(0);
  await expect(selectAll.first()).not.toBeChecked();
  await expect(selectAll.last()).not.toBeChecked();

  // And coming back doesn't bring the ticks back
  await page.getByRole('link', { name: 'Previous page' }).first().click();
  await expect(page.getByText('1 of 2').first()).toBeVisible();
  await hydrated(page);
  await expect(rows).toHaveCount(20);
  await expect(ticked).toHaveCount(0);

  // After a delete, the rows that move up aren't the rows that were ticked
  await rows.nth(0).check();
  await rows.nth(1).check();
  await bulkActions.selectOption('delete');
  await apply.click();
  await expect(page.getByText('Deleted 2 posts')).toBeVisible();
  await hydrated(page);
  await expect(page.locator('tbody tr').first()).toContainText(`${prefix} Post 23`);
  await expect(ticked).toHaveCount(0);
  await expect(bulkActions).toHaveValue('');
  // So Apply, again, deletes nothing: it did delete the next two
  const applied = page.waitForResponse((response) => response.request().method() === 'POST');
  await apply.click();
  await applied;
  expect(await graphql.post(posts[22].id)).not.toBeNull();
  expect(await graphql.post(posts[21].id)).not.toBeNull();

  // The search box says what the list is showing
  await hydrated(page);
  await expect(page.getByPlaceholder('Search Posts')).toHaveValue(prefix);
  await page.getByRole('complementary').getByRole('link', { name: 'All Posts' }).click();
  await expect(page).toHaveURL(/\/admin\/post$/);
  await hydrated(page);
  await expect(page.getByPlaceholder('Search Posts')).toHaveValue('');
});

test("shows a row's own box where another row's was ticked", async ({ page, prefix, graphql }) => {
  const alpha = await graphql.createVenue(`${prefix} Alpha`);
  const beta = await graphql.createVenue(`${prefix} Beta`);
  const box = page.getByRole('checkbox', { name: /^Exclude from search: / });

  await page.goto('/admin/venue');
  await search(page, 'Search Venues', `${prefix} Alpha`);
  await hydrated(page);
  await expect(box).toHaveCount(1);
  await box.check();
  await expect.poll(async () => (await graphql.venue(alpha.id))?.excludeFromSearch).toBe(true);

  // The other venue is now the list's only row, where the first one was
  await search(page, 'Search Venues', `${prefix} Beta`);
  await expect(page.getByRole('link', { name: `${prefix} Beta` })).toBeVisible();
  await hydrated(page);
  await expect(box).toHaveAccessibleName(`Exclude from search: ${prefix} Beta`);
  await expect(box).not.toBeChecked();
  expect((await graphql.venue(beta.id))?.excludeFromSearch).toBeFalsy();
});

test('closes the menu on a narrow screen once it has gone to a page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin/artist');
  await hydrated(page);
  const menu = page.locator('header details');
  // The site's name sits over the rest of the bar
  await menu.locator('summary').click({ position: { x: 20, y: 28 } });
  await expect(menu).toHaveAttribute('open', '');

  await menu.getByRole('link', { name: 'Venues' }).click();
  await expect(page.getByRole('heading', { name: 'Venues' })).toBeVisible();
  await hydrated(page);
  await expect(menu).not.toHaveAttribute('open');
});
