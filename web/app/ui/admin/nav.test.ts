import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { adminNav, isPageCurrent, isSectionActive } from './nav.ts';

const sections = adminNav.flat();
const section = (label: string) => {
  const found = sections.find((item) => item.label === label);
  assert.ok(found, `missing nav section ${label}`);
  return found;
};

describe('isSectionActive', () => {
  it('matches the dashboard only on /admin, not on non-admin paths', () => {
    const dashboard = section('dashboard.label');
    assert.equal(isSectionActive(dashboard, '/admin'), true);
    assert.equal(isSectionActive(dashboard, '/admin/post'), false);
    assert.equal(isSectionActive(dashboard, '/'), false);
    assert.equal(isSectionActive(dashboard, '/login'), false);
  });

  it('matches nested pages under a section and never matches the site link', () => {
    assert.equal(isSectionActive(section('settings.label'), '/admin/settings/media'), true);
    assert.equal(isSectionActive(section('shows.heading'), '/admin/show/listings/v1'), true);
    assert.equal(
      isSectionActive(section('establishments.heading'), '/admin/establishment/cuisine/c1'),
      true
    );
    assert.equal(isSectionActive(section('admin.viewSite'), '/admin'), false);
  });
});

describe('isPageCurrent', () => {
  const pages = sections.flatMap((item) => item.pages ?? []);
  const current = (path: string) =>
    pages
      .filter((page) => isPageCurrent(page, new URL(path, 'http://localhost')))
      .map((page) => page.label);

  it("matches only a page's own link, whatever the query", () => {
    for (const page of pages) {
      assert.deepEqual(current(page.href), [page.label]);
      assert.deepEqual(current(`${page.href}?page=2`), [page.label]);
    }
  });

  it("matches a page's other addresses", () => {
    assert.deepEqual(current('/admin/show/listings/v1'), ['shows.listings.nav']);
    assert.deepEqual(current('/admin/settings'), ['settings.site.label']);
  });

  it('matches nothing on an edit page, which has no link', () => {
    assert.deepEqual(current('/admin/show/s1'), []);
    assert.deepEqual(current('/admin/media/m1'), []);
    assert.deepEqual(current('/admin/establishment/r1'), []);
    assert.deepEqual(current('/admin/establishment/cuisine/c1'), []);
  });
});
