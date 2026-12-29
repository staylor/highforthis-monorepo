import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../support/test.ts';
import { hydrated, stubMap, stubShowsPreview } from '../support/ui.ts';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectAccessible(page: Page, label: string) {
  // Finish entrance animations so axe measures settled colors rather than mid-fade opacity
  await page.evaluate(() =>
    Promise.allSettled(
      document.getAnimations().map((animation) => {
        try {
          animation.finish();
        } catch {
          animation.cancel();
        }
        return animation.finished;
      })
    )
  );
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    nodes: violation.nodes.slice(0, 3).map((node) => ({
      target: node.target,
      failureSummary: node.failureSummary,
    })),
  }));
  expect(summary, `Accessibility violations on ${label}`).toEqual([]);
}

/**
 * Picks one seeded detail path of each kind from /sitemap.xml. Other tests add and delete pages while
 * these are visited, so it's never one of theirs: the sitemap has the newest shows, posts and episodes
 * first, so the last of a kind is the seed's, and the slugs the tests make start with "e2e-".
 */
async function sampleDetailPaths(xml: string) {
  const prefixes = ['/post/', '/artist/', '/venue/', '/video/', '/podcast/', '/shows/'] as const;
  const skip = ['/shows/calendar', '/shows/history', '/shows/map', '/shows/stats'];
  const picked = new Map<string, string>();

  for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    if (!URL.canParse(loc)) continue;
    const { pathname } = new URL(loc);
    if (skip.some((excluded) => pathname.startsWith(excluded))) continue;
    const match = prefixes.find((prefix) => pathname.startsWith(prefix) && pathname !== prefix);
    if (match && !pathname.startsWith(`${match}e2e-`)) {
      picked.set(match, pathname);
    }
  }
  return [...picked.values()];
}

test.describe('public site accessibility', () => {
  // Public pages and /login are audited as a signed-out visitor
  test.use({ storageState: { cookies: [], origins: [] } });
  test.beforeEach(async ({ page }) => {
    await stubMap(page);
    await stubShowsPreview(page);
  });

  test('meets WCAG 2.2 AA across public routes and seeded detail pages', async ({
    page,
    request,
  }) => {
    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.ok()).toBe(true);
    const details = await sampleDetailPaths(await sitemap.text());
    expect(details.length).toBeGreaterThan(0);

    const paths = [
      '/',
      '/shows',
      '/shows/calendar',
      '/shows/map',
      '/shows/history',
      '/shows/stats/artist',
      '/shows/stats/venue',
      '/places',
      '/posts',
      '/videos',
      '/podcast',
      '/search?q=new+york',
      '/es/shows',
      '/fr/shows',
      '/pt/shows',
      '/login',
      ...details,
    ];

    for (const path of paths) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expectAccessible(page, path);
    }
  });

  test('meets WCAG 2.2 AA in dark mode and open navigation menus', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('darkMode', '1'));

    for (const path of [
      '/',
      '/shows',
      '/shows/calendar',
      '/shows/map',
      '/shows/stats/artist',
      '/places',
      '/posts',
      '/videos',
      '/podcast',
      '/search?q=new+york',
    ]) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveClass(/dark/);
      await expectAccessible(page, `${path} (dark)`);
    }

    await page.goto('/shows');
    await hydrated(page);
    await page.getByRole('button', { name: 'Language' }).click();
    await expectAccessible(page, '/shows (language menu open)');

    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Music' }).click();
    await expectAccessible(page, '/shows (music menu open)');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/shows');
    await hydrated(page);
    await page.getByRole('button', { name: 'Menu' }).click();
    await expectAccessible(page, '/shows (mobile menu open)');
  });

  test('meets WCAG 2.2 AA and reflows with shows on the calendar and the map', async ({
    page,
    upcoming,
  }) => {
    async function checkLooks(label: string, width: number) {
      for (const look of ['light', 'dark', 'forced-colors']) {
        await page.emulateMedia({ forcedColors: look === 'forced-colors' ? 'active' : 'none' });
        await page.evaluate(
          (dark) => document.documentElement.classList.toggle('dark', dark),
          look === 'dark'
        );
        await expectAccessible(page, `${label} (${look}, ${width}px)`);
      }
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth, `${label} at ${width}px`).toBeLessThanOrEqual(width);
    }

    for (const { path, shown } of [
      { path: '/shows', shown: page.getByText(upcoming.venues[0]) },
      { path: '/shows/calendar', shown: page.getByText(upcoming.venues[0]) },
      { path: '/shows/map', shown: page.getByRole('img', { name: 'Map of the shows' }) },
    ]) {
      for (const width of [1280, 320]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(path);
        await expect(shown.filter({ visible: true }).first()).toBeVisible();
        await checkLooks(path, width);
        // Keep the interactive map in the audit as well as the new static preview.
        if (path === '/shows/map') {
          await hydrated(page);
          await page.getByRole('button', { name: /^New York \(\d+\)$/ }).click();
          await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
          await checkLooks(`${path} interactive`, width);
        }
      }
    }
  });

  test('reflows cleanly at 320px width (WCAG 1.4.10) across every public and detail route in en, es, fr and pt', async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.ok()).toBe(true);
    const details = await sampleDetailPaths(await sitemap.text());
    expect(details.length).toBeGreaterThan(0);

    const englishPaths = [
      '/',
      '/shows',
      '/shows/calendar',
      '/shows/map',
      '/shows/history',
      '/shows/stats/artist',
      '/shows/stats/venue',
      '/places',
      '/posts',
      '/videos',
      '/podcast',
      '/search?q=new+york',
      ...details,
    ];
    const localizedPaths = ['', '/es', '/fr', '/pt'].flatMap((prefix) =>
      englishPaths.map((path) => (prefix ? (path === '/' ? prefix : `${prefix}${path}`) : path))
    );

    for (const path of localizedPaths) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      const reflow = await page.evaluate(() => {
        const scrollWidth = document.documentElement.scrollWidth;
        if (scrollWidth <= 320) {
          return { scrollWidth, culprits: [] as string[] };
        }
        const culprits: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>('body *')) {
          const rect = el.getBoundingClientRect();
          if (rect.right > 320.5) {
            const tag = el.tagName.toLowerCase();
            const id = el.id ? `#${el.id}` : '';
            const text = (el.textContent ?? '').trim().slice(0, 32);
            culprits.push(`${tag}${id} (right=${Math.round(rect.right)}, "${text}")`);
            if (culprits.length >= 5) break;
          }
        }
        return { scrollWidth, culprits };
      });
      expect(
        reflow.scrollWidth,
        `${path} overflowed 320px (${reflow.scrollWidth}px): ${reflow.culprits.join(', ')}`
      ).toBeLessThanOrEqual(320);
    }
  });

  test('supports keyboard skip-link navigation and restores focus after closing video modal dialogs', async ({
    page,
  }) => {
    await page.goto('/shows');
    await hydrated(page);

    // First Tab lands on the skip link, which becomes visible on screen
    await page.keyboard.press('Tab');
    const skipLink = page.locator('a[href="#main"]');
    await expect(skipLink).toBeFocused();
    const skipBox = await skipLink.boundingBox();
    expect(skipBox?.width ?? 0).toBeGreaterThan(24);
    expect(skipBox?.height ?? 0).toBeGreaterThan(24);

    // Activating the skip link focuses <main id="main">, and the next Tab enters <main>'s first link
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
    await page.keyboard.press('Tab');
    const insideMain = await page.evaluate(() => document.activeElement?.closest('#main') !== null);
    expect(insideMain, 'next Tab after skip link enters <main>').toBe(true);

    // VideoTile modal dialog: Enter opens modal, traps Tab inside <dialog>, and restores focus on Escape and Close
    await page.goto('/videos');
    await hydrated(page);
    const firstTile = page.locator('main a[aria-label^="Play "]').first();
    await firstTile.focus();
    await expect(firstTile).toBeFocused();

    await page.keyboard.press('Enter');
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    const closeButton = dialog.getByRole('button', { name: 'Close' });
    await expect(closeButton).toBeFocused();

    // Navigate within the modal dialog's links/close button; outside page controls stay inert
    for (const key of ['Shift+Tab', 'Shift+Tab', 'Tab', 'Tab'] as const) {
      await page.keyboard.press(key);
      const leakedOutside = await page.evaluate(() => {
        const active = document.activeElement;
        return Boolean(
          active && active !== document.body && active.closest('dialog[open]') === null
        );
      });
      expect(leakedOutside, `${key} never escapes modal <dialog> to inert page`).toBe(false);
    }
    await expect(closeButton).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(firstTile).toBeFocused();

    // Reopen and dismiss via the Close button with Enter
    await page.keyboard.press('Enter');
    await expect(closeButton).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(firstTile).toBeFocused();
  });

  test('renders custom controls visibly and meets WCAG 2.2 AA in Forced Colors Mode', async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });

    for (const path of [
      '/',
      '/shows',
      '/shows/calendar',
      '/shows/map',
      '/shows/stats/artist',
      '/shows/stats/venue',
      '/places',
      '/posts',
      '/videos',
      '/podcast',
    ]) {
      await page.goto(path);
      await expectAccessible(page, `${path} (forced-colors)`);
    }

    // Verify custom controls (DarkMode switch thumb, ShowsNav underline, and Stats pill tab) retain visible system borders/colors
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/shows/stats/artist');
    await hydrated(page);

    const controlStyles = await page.evaluate(() => {
      const track = document.querySelector<HTMLElement>('input#dark-mode + div');
      const activeTab = document.querySelector<HTMLElement>(
        'main a[href="/shows/stats/artist"][aria-current="page"]'
      );
      const inactiveTab = document.querySelector<HTMLElement>(
        'main a[href="/shows/stats/venue"]:not([aria-current])'
      );
      const activeShowsTab = document.querySelector<HTMLElement>(
        'nav[aria-label="Shows"] a[aria-current="page"]'
      );
      const inactiveShowsTab = document.querySelector<HTMLElement>(
        'nav[aria-label="Shows"] a:not([aria-current])'
      );
      const thumbBg = track ? getComputedStyle(track, '::before').backgroundColor : '';
      const trackBorder = track ? getComputedStyle(track).borderTopWidth : '';
      const activeTabBorder = activeTab ? getComputedStyle(activeTab).borderTopColor : '';
      const inactiveTabBorder = inactiveTab ? getComputedStyle(inactiveTab).borderTopColor : '';
      const activeShowsStyle = activeShowsTab
        ? getComputedStyle(activeShowsTab).borderBottomStyle
        : '';
      const inactiveShowsStyle = inactiveShowsTab
        ? getComputedStyle(inactiveShowsTab).borderBottomStyle
        : '';
      return {
        thumbBg,
        trackBorder,
        activeTabBorder,
        inactiveTabBorder,
        activeShowsStyle,
        inactiveShowsStyle,
      };
    });

    expect(controlStyles.trackBorder).toBe('1px');
    expect(controlStyles.thumbBg).not.toBe('rgba(0, 0, 0, 0)');
    expect(controlStyles.activeTabBorder).not.toBe(controlStyles.inactiveTabBorder);
    expect(controlStyles.activeShowsStyle).toBe('solid');
    expect(controlStyles.inactiveShowsStyle).toBe('none');
  });
});

test.describe('admin accessibility', () => {
  test('meets WCAG 2.2 AA across admin dashboard, lists, and forms', async ({ page }) => {
    const paths = [
      '/admin',
      '/admin/show',
      '/admin/show/add',
      '/admin/post',
      '/admin/post/add',
      '/admin/artist',
      '/admin/venue',
      '/admin/video',
      '/admin/podcast',
      '/admin/media',
      '/admin/user',
      '/admin/passkeys',
      '/admin/settings',
    ];

    for (const path of paths) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expectAccessible(page, path);
    }
  });

  test('traps and restores keyboard focus on the admin media PickerDialog and passes forced-colors checks', async ({
    page,
  }) => {
    await page.goto('/admin/post/add');
    await hydrated(page);

    const openPicker = page.getByRole('button', { name: 'Set Featured Media' });
    await openPicker.focus();
    await expect(openPicker).toBeFocused();

    await page.keyboard.press('Enter');
    const picker = page.getByRole('dialog', { name: 'Media' });
    await expect(picker).toBeVisible();

    const focusedInPicker = await page.evaluate(
      () => document.activeElement?.closest('dialog[open]') !== null
    );
    expect(focusedInPicker, 'initial focus moves inside PickerDialog').toBe(true);

    await page.keyboard.press('Escape');
    await expect(picker).toBeHidden();
    await expect(openPicker).toBeFocused();

    // Reopen and dismiss via the Close button
    await page.keyboard.press('Enter');
    await expect(picker).toBeVisible();
    await picker.getByRole('button', { name: 'Close' }).click();
    await expect(picker).toBeHidden();
    await expect(openPicker).toBeFocused();

    await page.emulateMedia({ forcedColors: 'active' });
    await expectAccessible(page, '/admin/post/add (forced-colors)');
  });
});
