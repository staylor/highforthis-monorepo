import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { adminNav, isSectionActive } from './nav.ts';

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
    assert.equal(isSectionActive(section('admin.viewSite'), '/admin'), false);
  });
});
