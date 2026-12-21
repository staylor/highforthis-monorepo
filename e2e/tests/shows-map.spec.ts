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

test('draws a venue page map on click and keeps Open in Maps if tiles fail', async ({
  page,
  upcoming,
}) => {
  const venue = upcoming.venues[0];
  await stubMap(page);
  await page.goto('/shows/map');
  await page.getByRole('main').getByRole('link', { name: venue }).click();
  await expect(page.getByRole('link', { name: /Open in Maps/ })).toBeVisible();
  await page.getByRole('button', { name: 'View Map' }).click();
  await expect(page.getByRole('region', { name: `Map of ${venue}` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();

  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('link', { name: 'Español' }).click();
  await expect(page.getByRole('region', { name: `Mapa de ${venue}` })).toBeVisible();
  await expect(page.getByRole('link', { name: /Abrir en Mapas/ })).toBeVisible();

  const venueUrl = page.url();
  await page.unroute('https://tiles.openfreemap.org/**');
  await page.route('https://tiles.openfreemap.org/**', (route) => route.abort());
  await page.goto(venueUrl);
  await page.getByRole('button', { name: 'Ver mapa' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'No se pudo cargar el mapa.' })
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /Abrir en Mapas/ })).toBeVisible();
});
