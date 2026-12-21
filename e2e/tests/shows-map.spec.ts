import { expect, test } from '../support/test.ts';
import { hydrated, stubMap } from '../support/ui.ts';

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

test('upgrades a venue page map to interactive MapLibre and falls back to the preview if tiles fail', async ({
  page,
  upcoming,
}) => {
  const venue = upcoming.venues[0];
  await stubMap(page);
  await page.goto('/shows/map');
  await page.getByRole('main').getByRole('link', { name: venue }).click();
  // Navigating from within the site activates MapLibre automatically
  await expect(page.getByRole('region', { name: `Map of ${venue}` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open in Maps/ })).toBeVisible();

  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('link', { name: 'Español' }).click();
  await expect(page.getByRole('region', { name: `Mapa de ${venue}` })).toBeVisible();
  await expect(page.getByRole('link', { name: /Abrir en Mapas/ })).toBeVisible();

  // On a cold load where client tiles fail, the static preview and Open in Maps stay visible
  const venueUrl = page.url();
  await page.unroute('https://tiles.openfreemap.org/**');
  await page.route('https://tiles.openfreemap.org/**', (route) => route.abort());
  // The preview normally comes from a separate server-side OpenFreeMap request.
  await page.route('**/maps/venue/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"/>',
    })
  );
  const failedStyle = page.waitForEvent('requestfailed', (request) =>
    request.url().startsWith('https://tiles.openfreemap.org/styles/')
  );
  await page.goto(venueUrl);
  await hydrated(page);
  await expect(page.getByRole('img', { name: `Mapa de ${venue}` })).toBeVisible();
  await page.mouse.move(10, 10);
  await failedStyle;
  await expect(page.locator('.maplibregl-map')).toHaveCount(0);
  await expect(page.getByRole('img', { name: `Mapa de ${venue}` })).toBeVisible();
  await expect(page.getByRole('link', { name: /Abrir en Mapas/ })).toBeVisible();
});

test("sends a reader in the dark only a venue's dark map", async ({ page, upcoming }) => {
  const venue = upcoming.venues[0];
  const asked: string[] = [];
  // The preview normally comes from a separate server-side OpenFreeMap request.
  await page.route('**/maps/venue/**', (route) => {
    asked.push(new URL(route.request().url()).pathname.split('/').at(-1)!);
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"/>',
    });
  });
  await stubMap(page);
  await page.goto('/shows/map');
  const href = await page.getByRole('main').getByRole('link', { name: venue }).getAttribute('href');
  const preview = page.getByRole('img', { name: `Map of ${venue}` });

  await page.goto(href!);
  await hydrated(page);
  await expect(preview).toHaveJSProperty('complete', true);
  expect(asked).toEqual(['light.webp']);

  // The switch keeps its choice in the browser, and tells the server with a cookie, so the next
  // page starts with the dark map: the light one, which the page would be told to fetch before
  // any script could say otherwise, isn't in it
  await page.locator('label[for="dark-mode"]').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  asked.length = 0;
  await page.reload();
  await hydrated(page);
  await expect(preview).toHaveAttribute('src', /\/dark\.webp/);
  await expect(preview).toHaveJSProperty('complete', true);
  expect(asked).toEqual(['dark.webp']);
});
