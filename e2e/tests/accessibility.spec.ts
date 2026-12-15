import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../support/test.ts';
import { hydrated } from '../support/ui.ts';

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

/** Picks one seeded detail path of each kind from /sitemap.xml. */
async function sampleDetailPaths(xml: string) {
  const prefixes = ['/post/', '/artist/', '/venue/', '/video/', '/podcast/', '/shows/'] as const;
  const skip = ['/shows/history', '/shows/stats'];
  const picked = new Map<string, string>();

  for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    if (!URL.canParse(loc)) continue;
    const { pathname } = new URL(loc);
    if (skip.some((excluded) => pathname.startsWith(excluded))) continue;
    const match = prefixes.find((prefix) => pathname.startsWith(prefix) && pathname !== prefix);
    if (match && !picked.has(match)) {
      picked.set(match, pathname);
    }
  }
  return [...picked.values()];
}

test.describe('public site accessibility', () => {
  // Public pages and /login are audited as a signed-out visitor
  test.use({ storageState: { cookies: [], origins: [] } });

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
      '/shows/history',
      '/shows/stats/artist',
      '/shows/stats/venue',
      '/posts',
      '/videos',
      '/podcast',
      '/es/shows',
      '/fr/shows',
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

    for (const path of ['/', '/shows', '/shows/stats/artist', '/posts', '/videos', '/podcast']) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveClass(/dark/);
      await expectAccessible(page, `${path} (dark)`);
    }

    await page.goto('/shows');
    await hydrated(page);
    await page.getByRole('button', { name: 'Language' }).click();
    await expectAccessible(page, '/shows (language menu open)');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/shows');
    await hydrated(page);
    await page.getByRole('button', { name: 'Menu' }).click();
    await expectAccessible(page, '/shows (mobile menu open)');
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
});
