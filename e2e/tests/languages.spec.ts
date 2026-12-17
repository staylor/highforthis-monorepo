import { expect, test } from '../support/test.ts';
import { hydrated } from '../support/ui.ts';

// The header's list of languages is the browser's own popover, with no script of ours. Only a
// browser can say that it opens, that a language leads to the page in it, and that the list isn't
// still open over the page it led to.

test('chooses a language from the header’s list, which closes behind it', async ({ page }) => {
  await page.goto('/shows');
  const spanish = page.getByRole('link', { name: 'Español' });
  await expect(spanish).toBeHidden();

  await page.getByRole('button', { name: 'Language' }).click();
  await expect(page.locator('#languages').getByText('English')).toHaveAttribute(
    'aria-current',
    'true'
  );

  // Once the page has hydrated, the link is followed without leaving the document, which would
  // close the list by itself
  await hydrated(page);
  await spanish.click();
  await expect(page).toHaveURL('/es/shows');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  const english = page.getByRole('link', { name: 'English' });
  await expect(english).toBeHidden();

  // Escape closes it, and leaves the keyboard on its button
  const button = page.getByRole('button', { name: 'Idioma' });
  await button.click();
  await expect(english).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(english).toBeHidden();
  await expect(button).toBeFocused();
});

test('lists the languages beside a globe in a phone’s menu, which closes behind one', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/shows');
  // The header's own globe is for wider screens
  await expect(page.getByRole('button', { name: 'Language' })).toBeHidden();

  await hydrated(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  const languages = page.getByRole('list', { name: 'Language' });
  await expect(languages.getByText('English')).toHaveAttribute('aria-current', 'true');

  await languages.getByRole('link', { name: 'Español' }).click();
  await expect(page).toHaveURL('/es/shows');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  const spanish = page.getByRole('list', { name: 'Idioma' });
  await expect(spanish).toBeHidden();

  await page.getByRole('button', { name: 'Menú' }).click();
  await expect(spanish.getByText('Español')).toHaveAttribute('aria-current', 'true');
  await expect(spanish.getByRole('link', { name: 'English' })).toHaveAttribute('href', '/shows');
});

test('fits Spanish tabs on a narrow phone and reaches French in landscape', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/es/shows');
  await hydrated(page);
  const tabs = page.getByRole('navigation', { name: 'Conciertos', exact: true });
  await expect(tabs.getByRole('link')).toHaveCount(4);
  await expect(tabs.getByRole('link').last()).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.setViewportSize({ width: 568, height: 320 });
  await page.getByRole('button', { name: 'Menú' }).click();
  const french = page.getByRole('list', { name: 'Idioma' }).getByRole('link', { name: 'Français' });
  await french.scrollIntoViewIfNeeded();
  await expect(french).toBeInViewport({ ratio: 1 });
  await french.click();
  await expect(page).toHaveURL('/fr/shows');
});
