import { expect, test } from '../support/test.ts';
import { hydrated, showsMapFrames, stubMap, stubShowsPreview } from '../support/ui.ts';

test.use({ storageState: { cookies: [], origins: [] } });

test.beforeEach(({ page }) => stubShowsPreview(page));

const previewImage = {
  contentType: 'image/svg+xml',
  body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"/>',
};

test('has the preview for the width of the page, unscaled and in the middle of its frame', async ({
  page,
  upcoming,
}) => {
  await stubMap(page);
  expect(upcoming.venues.length).toBeGreaterThan(0);
  for (const [width, frame, text] of [
    [320, 'small'],
    [390, 'phone'],
    [740, 'tablet'],
    [1024, 'desktop'],
    [1280, 'desktop'],
    // The page is as wide as its text is large
    [1920, 'desktop', '24px'],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/shows/map');
    await hydrated(page);
    if (text) {
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), text);
    }
    const preview = page.getByRole('img', { name: 'Map of the shows' });
    await expect(preview).toBeVisible();
    const { picture, shown, room, offset } = await preview.evaluate((img: HTMLImageElement) => {
      const box = img.getBoundingClientRect();
      const around = img.closest('picture')!.getBoundingClientRect();
      return {
        picture: { width: img.naturalWidth, height: img.naturalHeight },
        shown: { width: box.width, height: box.height },
        room: around.width - box.width,
        offset: Math.max(
          Math.abs(box.left + box.right - around.left - around.right) / 2,
          Math.abs(box.top + box.bottom - around.top - around.bottom) / 2
        ),
      };
    });
    expect(picture).toEqual(showsMapFrames[frame]);
    expect(shown).toEqual(picture);
    expect(room).toBeLessThanOrEqual(0);
    expect(offset).toBeLessThan(1);
  }
});

test('loads the interactive shows map when only its preview fails', async ({ page, upcoming }) => {
  await stubMap(page);
  await page.route('**/maps/shows/**', (route) => route.fulfill({ status: 503 }));
  await page.goto('/shows/map');
  await expect(page.getByRole('region', { name: 'Map of the shows' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
  await expect(
    page.getByRole('main').getByRole('link', { name: upcoming.venues[0] })
  ).toBeVisible();
});

test('shows the server-rendered preview first, upgrades to MapLibre on interaction, and switches language', async ({
  page,
  upcoming,
}) => {
  await stubMap(page);
  const library: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/vendor/maplibre-gl')) library.push(request.url());
  });
  await page.goto('/shows/map');
  await hydrated(page);
  const preview = page.getByRole('img', { name: 'Map of the shows' });
  await expect(preview).toBeVisible();
  await expect(page.getByRole('link', { name: '© OpenMapTiles' })).toBeVisible();
  await expect(page.getByRole('link', { name: '© OpenStreetMap contributors' })).toBeVisible();
  const areas = page.getByRole('group', { name: 'Areas' });
  await expect(areas.getByRole('button', { name: /^New York \(\d+\)$/ })).toBeEnabled();
  await expect(areas.getByRole('button', { name: /^Las Vegas \(\d+\)$/ })).toBeEnabled();
  for (const venue of upcoming.venues) {
    await expect(page.getByRole('main').getByRole('link', { name: venue })).toBeVisible();
  }
  // MapLibre stays unloaded until the reader interacts with the map or picks an area
  await page.mouse.move(10, 10);
  await page.mouse.wheel(0, 300);
  expect(library).toEqual([]);

  // The library, its worker and its styles load under the site's own policy for scripts
  await areas.getByRole('button', { name: /^Las Vegas \(\d+\)$/ }).click();
  expect(library).not.toEqual([]);
  await expect(page.getByRole('region', { name: 'Map of the shows' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
  await expect(preview).toHaveCount(0);

  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('link', { name: 'Español' }).click();
  await expect(page).toHaveURL(/\/es\/shows\/map$/);
  await expect(page.getByRole('region', { name: 'Mapa de los conciertos' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Acercar' })).toBeVisible();
});

test('keeps the preview when MapLibre fails, and lists the venues when the preview fails too', async ({
  page,
  upcoming,
}) => {
  await page.route('https://tiles.openfreemap.org/**', (route) => route.abort());
  const failedStyle = page.waitForEvent('requestfailed', (request) =>
    request.url().startsWith('https://tiles.openfreemap.org/styles/')
  );
  await page.goto('/shows/map');
  await hydrated(page);
  const preview = page.getByRole('img', { name: 'Map of the shows' });
  await expect(preview).toBeVisible();
  await preview.hover();
  await failedStyle;
  await expect(page.locator('.maplibregl-map')).toHaveCount(0);
  await expect(preview).toBeVisible();

  await page.unroute('**/maps/shows/*/*');
  await page.route('**/maps/shows/**', (route) =>
    route.fulfill({ status: 503, body: 'Map unavailable' })
  );
  await page.goto('/shows/map');
  await expect(page.getByRole('status').filter({ hasText: "The map couldn't load" })).toBeVisible();
  for (const venue of upcoming.venues) {
    await expect(page.getByRole('main').getByRole('link', { name: venue })).toBeVisible();
  }
});

test('upgrades a venue page map to interactive MapLibre for a reader who goes to it, and falls back to the preview if the style fails', async ({
  page,
  upcoming,
}) => {
  const venue = upcoming.venues[0];
  await stubMap(page);
  await page.route('**/maps/venue/**', (route) => route.fulfill(previewImage));
  await page.goto('/shows/map');
  await hydrated(page);
  await page.getByRole('main').getByRole('link', { name: venue }).click();
  await expect(page).toHaveURL(/\/venue\//);
  await hydrated(page);
  // The map is drawn for a reader who goes to use it: here, one whose mouse is over it
  await page.getByRole('img', { name: `Map of ${venue}` }).hover();
  await expect(page.getByRole('region', { name: `Map of ${venue}` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open in Maps/ })).toBeVisible();

  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('link', { name: 'Español' }).click();
  await expect(page.getByRole('region', { name: `Mapa de ${venue}` })).toBeVisible();
  await expect(page.getByRole('link', { name: /Abrir en Mapas/ })).toBeVisible();

  // On a cold load where the map's style fails, the static preview and Open in Maps stay visible
  const venueUrl = page.url();
  await page.unroute('https://tiles.openfreemap.org/**');
  await page.route('https://tiles.openfreemap.org/**', (route) => route.abort());
  const failedStyle = page.waitForEvent('requestfailed', (request) =>
    request.url().startsWith('https://tiles.openfreemap.org/styles/')
  );
  const library: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/vendor/maplibre-gl')) library.push(request.url());
  });
  await page.goto(venueUrl);
  await hydrated(page);
  const preview = page.getByRole('img', { name: `Mapa de ${venue}` });
  await expect(preview).toBeVisible();
  // A reader who moves the mouse, scrolls and tabs through the rest of the page isn't sent MapLibre
  await page.mouse.move(10, 10);
  await page.mouse.wheel(0, 300);
  await page.keyboard.press('Tab');
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
  expect(library).toEqual([]);
  await preview.hover();
  await failedStyle;
  expect(library).not.toEqual([]);
  await expect(page.locator('.maplibregl-map')).toHaveCount(0);
  await expect(preview).toBeVisible();
  await expect(page.getByRole('link', { name: /Abrir en Mapas/ })).toBeVisible();

  // A click on the preview tries again, once the style can come
  await page.unroute('https://tiles.openfreemap.org/**');
  await stubMap(page);
  await preview.click();
  await expect(page.getByRole('region', { name: `Mapa de ${venue}` })).toBeVisible();
  await expect(preview).toHaveCount(0);
});

test('keeps the preview when the style loads but its vector source fails, then retries', async ({
  page,
  upcoming,
}) => {
  const venue = upcoming.venues[0];
  await stubMap(page);
  await page.goto('/shows/map');
  const href = await page.getByRole('main').getByRole('link', { name: venue }).getAttribute('href');
  await page.route('**/maps/venue/**', (route) => route.fulfill(previewImage));
  await page.goto(href!);
  await hydrated(page);

  const source = 'https://tiles.openfreemap.org/planet';
  await page.route('https://tiles.openfreemap.org/styles/*', (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: { openmaptiles: { type: 'vector', url: source } },
        layers: [
          { id: 'roads', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation' },
        ],
      },
    })
  );
  // stubMap aborts the TileJSON request. MapLibre can still signal load with no streets.
  const failed = page.waitForEvent('requestfailed', (request) => request.url() === source);
  const preview = page.getByRole('img', { name: `Map of ${venue}` });
  await preview.hover();
  await failed;
  await expect(page.locator('.maplibregl-map')).toHaveCount(0);
  await expect(preview).toBeVisible();
  await expect(page.getByRole('link', { name: '© OpenMapTiles' })).toBeVisible();
  await expect(page.getByRole('link', { name: '© OpenStreetMap contributors' })).toBeVisible();

  await page.unroute('https://tiles.openfreemap.org/styles/*');
  await preview.click();
  await expect(page.getByRole('region', { name: `Map of ${venue}` })).toBeVisible();
  await expect(preview).toHaveCount(0);
});

test("leaves out a venue's map when its preview failed before the page's scripts ran", async ({
  page,
  upcoming,
}) => {
  const venue = upcoming.venues[0];
  await page.goto('/shows/map');
  const href = await page.getByRole('main').getByRole('link', { name: venue }).getAttribute('href');

  await page.route('**/maps/venue/**', (route) =>
    route.fulfill({ status: 503, body: 'Map unavailable' })
  );
  // The page's scripts are held back until the picture has failed, so no script hears it fail
  const scripts = Promise.withResolvers<void>();
  await page.route('**/assets/**', async (route) => {
    if (route.request().resourceType() === 'script') await scripts.promise;
    await route.continue();
  });
  await page.goto(href!, { waitUntil: 'commit' });
  const preview = page.locator(`img[alt="Map of ${venue}"]`);
  await expect(preview).toHaveJSProperty('complete', true);
  await expect(preview).toHaveJSProperty('naturalWidth', 0);
  scripts.resolve();
  await hydrated(page);
  await expect(preview).toHaveCount(0);
  await expect(page.getByRole('link', { name: '© OpenMapTiles' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '© OpenStreetMap contributors' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Open in Maps/ })).toBeVisible();
});

test("sends a reader in the dark only a venue's dark map", async ({ page, upcoming }) => {
  const venue = upcoming.venues[0];
  const asked: string[] = [];
  // The preview normally comes from a separate server-side OpenFreeMap request.
  await page.route('**/maps/venue/**', (route) => {
    asked.push(new URL(route.request().url()).pathname.split('/').at(-1)!);
    return route.fulfill(previewImage);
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
