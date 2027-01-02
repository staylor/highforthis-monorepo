import { expect, test } from '../support/test.ts';
import { hydrated } from '../support/ui.ts';

// What a search finds is search.spec.ts's. This is the page: a form, links and addresses, which
// work with no script of ours and then as navigations in place once the page has hydrated.

test('searches from the header, narrows to one kind and goes back', async ({
  page,
  graphql,
  prefix,
}) => {
  const artist = await graphql.createArtist(`${prefix} Quillwarble`);
  const venue = await graphql.createVenue(`${prefix} Quillwarble Hall`);
  await graphql.createShow({ artists: [artist.id], venue: venue.id });

  await page.goto('/');
  await hydrated(page);
  await page.getByRole('banner').getByRole('link', { name: 'Search' }).click();
  const box = page.getByRole('searchbox', { name: 'Search' });
  await expect(box).toBeFocused();
  // A screen reader says what's put in a status that was there before the search
  const status = await page.getByRole('main').getByRole('status').elementHandle();

  await box.fill('quillwarble');
  await box.press('Enter');
  await expect(page).toHaveURL('/search?q=quillwarble');
  await expect(page.getByText('3 results for “quillwarble”')).toBeVisible();
  expect(await status?.evaluate((node) => node.isConnected && node.textContent)).toBe(
    '3 results for “quillwarble”'
  );
  await expect(box).toHaveValue('quillwarble');

  const kinds = page.getByRole('navigation', { name: 'Results by type' });
  await kinds.getByRole('link', { name: 'Venues 1' }).click();
  await expect(page).toHaveURL('/search?q=quillwarble&type=venues');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Venues']);

  await page.goBack();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Artists', 'Venues', 'Shows']);
  await page.getByRole('link', { name: venue.name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(venue.name);
});

test('a place opens on the places’ page by itself', async ({ page, graphql, prefix }) => {
  const place = await graphql.createEstablishment({
    title: `${prefix} Mosswhistle`,
    description: 'Order the dumplings',
  });
  await page.goto('/search?q=mosswhistle');
  await hydrated(page);
  await page.getByRole('link', { name: place.title }).click();
  await expect(page).toHaveURL(`/places?place=${place.slug}`);
  await expect(page.getByRole('heading', { level: 2, name: place.title })).toBeVisible();
  await expect(page.getByRole('main').getByText('Order the dumplings')).toBeVisible();
});

test('a search link past the last page goes back to the first', async ({
  page,
  graphql,
  prefix,
}) => {
  const artist = await graphql.createArtist(`${prefix} Glintwave`);
  const after = Buffer.from('arrayconnection:23').toString('base64');
  await page.goto(`/es/search?q=glintwave&type=artists&after=${encodeURIComponent(after)}`);
  await expect(page).toHaveURL('/es/search?q=glintwave&type=artists');
  await expect(page.getByRole('link', { name: artist.name })).toBeVisible();
});

test.describe('without JavaScript, on a phone', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

  test('searches from the menu, in the page’s language', async ({ page, graphql, prefix }) => {
    const artist = await graphql.createArtist(`${prefix} Ombrelune`);

    await page.goto('/fr');
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('link', { name: 'Rechercher' }).click();
    await page.getByRole('searchbox', { name: 'Rechercher' }).fill('ombrelune');
    await page.getByRole('button', { name: 'Rechercher' }).click();

    await expect(page).toHaveURL('/fr/search?q=ombrelune');
    await expect(page.getByRole('link', { name: artist.name })).toHaveAttribute(
      'href',
      /^\/fr\/artist\//
    );
  });
});
