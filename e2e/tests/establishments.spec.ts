import { expect, test } from '../support/test.ts';
import { addedId, deleteRow, field, hydrated, stubMap } from '../support/ui.ts';

test('adds an establishment with a new cuisine and neighborhood, edits it and deletes it', async ({
  page,
  prefix,
  graphql,
}) => {
  // An unbroken word wider than a phone, and enough lines to scroll the pin's card.
  const cuisine = `${prefix} ${'A'.repeat(40)} Pizza`;
  const description = 'Candlelit pies. '.repeat(24).trim();
  const neighborhood = `${prefix} Carroll Gardens`;
  const title = `${prefix} Lucali`;
  await stubMap(page);

  await page.goto('/admin/establishment/cuisine/add');
  await field(page, 'Name').fill(cuisine);
  await page.getByRole('button', { name: 'Add Cuisine' }).click();
  await expect(page.getByText('Cuisine updated.')).toBeVisible();
  await expect(field(page, 'Slug')).toHaveValue(/pizza$/);
  const cuisineSlug = await field(page, 'Slug').inputValue();

  await page.goto('/admin/establishment/neighborhood/add');
  await field(page, 'Name').fill(neighborhood);
  await page.getByRole('button', { name: 'Add Neighborhood' }).click();
  await expect(page.getByText('Neighborhood updated.')).toBeVisible();

  await page.goto('/admin/establishment/add');
  await field(page, 'Title').fill(title);
  await field(page, 'Cuisine').selectOption({ label: cuisine });
  await field(page, 'Neighborhood').selectOption({ label: neighborhood });
  await field(page, 'Street Address').fill('575 Henry St');
  await page.getByRole('button', { name: 'Add Establishment' }).click();
  await expect(page.getByRole('heading', { name: 'Edit Establishment' })).toBeVisible();
  await expect(page.getByText('Establishment updated.')).toBeVisible();
  const id = await addedId(page, 'establishment');
  await expect(field(page, 'Slug')).toHaveValue(/lucali$/);
  await expect(field(page, 'Cuisine').locator('option:checked')).toHaveText(cuisine);

  // The empty choice clears the neighborhood
  await hydrated(page);
  await field(page, 'Type').selectOption({ label: 'Bar' });
  await field(page, 'Description').fill(description);
  await field(page, 'City').fill('  Brooklyn  ');
  await field(page, 'Latitude').fill('40.6818');
  await field(page, 'Longitude').fill('-74.0003');
  await field(page, 'Website').fill('https://www.lucali.com/');
  await field(page, 'Neighborhood').selectOption('');
  await page.getByRole('button', { name: 'Update Establishment' }).click();
  // The form should show the address the server returned, including any corrections or lookups.
  await expect(field(page, 'City')).toHaveValue('Brooklyn');
  expect(await graphql.establishment(id)).toMatchObject({
    city: 'Brooklyn',
    description,
    coordinates: { latitude: 40.6818, longitude: -74.0003 },
  });

  await page.goto(`/admin/establishment?search=${encodeURIComponent(cuisine)}`);
  const row = page.getByRole('row').filter({ hasText: title });
  await expect(row).toContainText('Brooklyn');
  await expect(row).toContainText('Bar');
  await expect(row.getByRole('link', { name: 'https://www.lucali.com/' })).toBeVisible();
  await expect(row).toContainText(cuisine);
  await expect(row).not.toContainText(neighborhood);

  // The site has it among the bars, and not among the restaurants. While no preview matches the
  // newly-added bar, the unfiltered page draws the live map right away instead of a stale picture.
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 720 });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.goto('/places/drinks');
  await hydrated(page);
  await expect(page.getByRole('img', { name: 'Map of the places' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Map of the places' })).toBeVisible();
  expect(await fits()).toBe(true);
  await page.getByRole('link', { name: `${cuisine} 1` }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('cuisine')).toBe(cuisineSlug);
  await expect(field(page, 'Cuisine')).toHaveValue(cuisineSlug);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Map of the places' })).toBeVisible();
  // The filter keeps the map, and its zoom buttons with it
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
  expect(await fits()).toBe(true);

  // A single pin is 16px above the center (viewOf). Wait for the map to finish moving to it.
  const canvas = page.locator('canvas.maplibregl-canvas');
  const { width, height } = (await canvas.boundingBox())!;
  const pin = { x: width / 2, y: height / 2 - 16 };
  await expect(async () => {
    await canvas.hover({ position: pin });
    await expect(canvas).toHaveCSS('cursor', 'pointer', { timeout: 500 });
  }).toPass({ timeout: 5_000 });
  await canvas.click({ position: pin });
  const card = page.getByRole('group', { name: title });
  await expect(card).toBeFocused();
  // A bar's picture is before its name
  await expect(card.getByText(`🍸 ${title}`, { exact: true })).toBeInViewport();
  await page.keyboard.press('Tab');
  await expect(card.getByRole('link', { name: /575 Henry St/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(card.getByRole('link', { name: `Website: ${title}` })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(canvas).toBeFocused();

  await page.getByRole('link', { name: 'Clear Filters' }).click();
  await page.getByRole('link', { name: /^View (All )?[\d,]+ Places?$/ }).click();
  await expect(page).toHaveURL('/places/drinks?view=all');
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  expect(await fits()).toBe(true);
  await page.getByRole('main').getByRole('link', { name: 'Eats', exact: true }).click();
  await expect(page).toHaveURL('/places/eats?view=all');
  await expect(page.getByRole('heading', { name: 'Eats' })).toBeVisible();
  await expect(page.getByRole('heading', { name: title })).toHaveCount(0);

  // A cuisine that an establishment has stays
  await page.setViewportSize(desktop);
  await page.goto(`/admin/establishment/cuisine?search=${encodeURIComponent(prefix)}`);
  await deleteRow(page, page.getByRole('row').filter({ hasText: cuisine }));
  await expect(
    page.getByText("Couldn't delete the cuisine: a restaurant or bar has it.")
  ).toBeVisible();

  await page.goto(`/admin/establishment?search=${encodeURIComponent(prefix)}`);
  await deleteRow(page, row);
  await expect(page.getByText('Deleted 1 establishment.')).toBeVisible();
  await expect(row).toHaveCount(0);
});
