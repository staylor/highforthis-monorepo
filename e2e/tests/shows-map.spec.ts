import { expect, test } from '../support/test.ts';
import { stubMap } from '../support/ui.ts';

test.use({ storageState: { cookies: [], origins: [] } });

test('draws the map of the shows, in the language the reader changes to', async ({
  page,
  upcoming,
}) => {
  await stubMap(page);
  await page.goto('/shows/map');
  // The library, its worker and its styles load under the site's own policy for scripts
  await expect(page.getByRole('region', { name: 'Map of the shows' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
  const areas = page.getByRole('group', { name: 'Areas' });
  await expect(areas.getByRole('button', { name: /^New York \(\d+\)$/ })).toBeEnabled();
  await expect(areas.getByRole('button', { name: /^Las Vegas \(\d+\)$/ })).toBeEnabled();
  for (const venue of upcoming.venues) {
    await expect(page.getByRole('main').getByRole('link', { name: venue })).toBeVisible();
  }

  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('link', { name: 'Español' }).click();
  await expect(page).toHaveURL(/\/es\/shows\/map$/);
  await expect(page.getByRole('region', { name: 'Mapa de los conciertos' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Acercar' })).toBeVisible();
});

test('lists the venues when the map has nowhere to come from', async ({ page, upcoming }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) => route.abort());
  await page.goto('/shows/map');
  await expect(page.getByRole('status').filter({ hasText: "The map couldn't load" })).toBeVisible();
  for (const venue of upcoming.venues) {
    await expect(page.getByRole('main').getByRole('link', { name: venue })).toBeVisible();
  }
});
