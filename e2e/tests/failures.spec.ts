import type { Page } from '@playwright/test';

import { expect, test } from '../support/test.ts';
import { addedId, field, hydrated } from '../support/ui.ts';

// What a person sees when the server fails, or can't be reached, under Remix's navigation, which
// shows the next page in the document that's open. Remix turns away every answer of 500 and up,
// and left alone that leaves the page as it was, saying nothing.

const UNANSWERED =
  'We couldn’t confirm whether this went through. Check the result before trying again.';

/**
 * Marks the document that's open, and says whether a later page is still that document: one shown
 * in place is, and one the browser loaded in full isn't.
 */
async function sameDocument(page: Page) {
  await page.evaluate(() => {
    (window as { marked?: boolean }).marked = true;
  });
  return () => page.evaluate(() => (window as { marked?: boolean }).marked === true);
}

test('shows a save that GraphQL failed, with what was entered', async ({
  page,
  prefix,
  graphql,
}) => {
  const title = `${prefix} Show`;
  const venue = await graphql.createVenue(`${prefix} Venue`);

  await page.goto('/admin/show/add');
  await hydrated(page);
  const still = await sameDocument(page);
  await field(page, 'Title').fill(title);
  await field(page, 'Date').fill('2026-03-08');
  await field(page, 'Venue').selectOption({ label: venue.name });

  // The venue goes while the form is open, so the database turns the show down. That's GraphQL's
  // failure, not the form's, and the page comes back as a 502.
  await graphql.removeVenue(venue.id);
  const posted = page.waitForResponse((response) => response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Add Show' }).click();
  expect((await posted).status()).toBe(502);

  await expect(page.getByRole('alert')).toContainText(
    "Couldn't save. Check the form and try again."
  );
  await expect(field(page, 'Title')).toHaveValue(title);
  await expect(field(page, 'Date')).toHaveValue('2026-03-08');
  await expect(page).toHaveURL('/admin/show/add');
  expect(await still()).toBe(true);
});

test('says when a post got no answer, and keeps what was typed to try again', async ({
  page,
  prefix,
  graphql,
}) => {
  const name = `${prefix} Artist`;

  await page.goto('/admin/artist/add');
  await hydrated(page);
  const still = await sameDocument(page);
  await field(page, 'Name').fill(name);
  await expect(page.getByText(UNANSWERED)).toHaveCount(0);

  // The connection drops as the form is posted
  await page.route('**/admin/artist/add', (route) =>
    route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fallback()
  );
  const add = page.getByRole('main').getByRole('button', { name: 'Add Artist' });
  await add.click();

  await expect(page.getByRole('alert')).toHaveText(UNANSWERED);
  await expect(field(page, 'Name')).toHaveValue(name);
  expect(await still()).toBe(true);

  // With the connection back, the same page saves
  await page.unroute('**/admin/artist/add');
  await add.click();
  const id = await addedId(page, 'artist');
  await expect(page.getByText(UNANSWERED)).toHaveCount(0);
  expect((await graphql.artist(id))?.name).toBe(name);
});

test("loads a page in full when navigation can't get it", async ({ page }) => {
  await page.goto('/admin/artist/add');
  await hydrated(page);
  const still = await sameDocument(page);

  // Remix asks for the next page with fetch, and that fails. The browser's own load gets through.
  await page.route('**/admin/venue', (route) =>
    route.request().resourceType() === 'fetch' ? route.abort('failed') : route.fallback()
  );
  await page.getByRole('complementary').getByRole('link', { name: 'Venues', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Venues' })).toBeVisible();
  await expect(page).toHaveURL('/admin/venue');
  expect(await still()).toBe(false);
});

test('keeps client navigation working after a canceled fallback load', async ({ page }) => {
  await page.goto('/admin/artist/add');
  await hydrated(page);
  const still = await sameDocument(page);
  const sidebar = page.getByRole('complementary');

  // A 204 response cancels the document navigation and leaves the current document in place.
  await page.route('**/admin/venue', (route) =>
    route.request().resourceType() === 'document'
      ? route.fulfill({ status: 204 })
      : route.abort('failed')
  );
  const fallback = page.waitForResponse((response) => response.request().isNavigationRequest());
  await sidebar.getByRole('link', { name: 'Venues', exact: true }).click();
  expect((await fallback).status()).toBe(204);
  expect(await still()).toBe(true);

  await sidebar.getByRole('link', { name: 'Artists', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Artists', exact: true })).toBeVisible();
  expect(await still()).toBe(true);
});

test('loads the page a post was sent on to when that page fails under navigation', async ({
  page,
  prefix,
  graphql,
}) => {
  const name = `${prefix} Artist`;

  await page.goto('/admin/artist/add');
  await hydrated(page);
  const still = await sameDocument(page);
  await field(page, 'Name').fill(name);

  // Let the real POST create the artist and follow its 303 redirect, then turn the redirected
  // response into a 500 so client navigation fails while the fallback full load succeeds.
  await page.evaluate(() => {
    const realFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await realFetch(input, init);
      if (response.redirected) {
        await response.body?.cancel();
        const failed = new Response('Server Error', { status: 500 });
        Object.defineProperties(failed, {
          redirected: { value: true },
          url: { value: response.url },
        });
        return failed;
      }
      return response;
    };
  });

  await page.getByRole('main').getByRole('button', { name: 'Add Artist' }).click();

  const id = await addedId(page, 'artist');
  await expect(page.getByRole('heading', { name: 'Edit Artist' })).toBeVisible();
  await expect(page.getByText('Artist updated.')).toBeVisible();
  await expect(page.getByText(UNANSWERED)).toHaveCount(0);
  expect(await still()).toBe(false);
  expect((await graphql.artist(id))?.name).toBe(name);
});
