import * as assert from 'remix/assert';
import { render } from 'remix/middleware/render';
import { createRouter } from 'remix/router';
import { describe, it, type TestContext } from 'remix/test';

import { assets } from '#/assets.ts';
import { getAdminT } from '#/lib/i18n.ts';
import { graphql } from '#/middleware/app.ts';
import type { AppContext } from '#/router.ts';
import { Message } from '#/ui/admin/message.tsx';

import {
  pastLastPage,
  renderAddPage,
  renderAdminPage,
  renderEditPage,
  type AdminSection,
} from './render-page.tsx';

const origin = 'http://localhost';
const translate = getAdminT();

// Without the controllers' middleware, so no session is needed
const router = createRouter({ middleware: [graphql(), render({ assets })] });
router.get('/admin/user', (context) =>
  renderAdminPage(
    context as unknown as AppContext,
    <Message param="deleted" text="Deleted 2 users" />,
    { title: 'Users' }
  )
);
// A section's add and edit pages, with a field to fill in
const fields = [{ prop: 'name', label: 'Name', type: 'text' as const }];
router.get('/admin/:section/new', (context) =>
  renderAddPage(context as unknown as AppContext, context.params.section as AdminSection, {
    fields,
  })
);
router.get('/admin/:section/edit', (context) =>
  renderEditPage(context as unknown as AppContext, context.params.section as AdminSection, {
    fields,
    data: { name: 'Wilco' },
  })
);

// A page with the status in its path
router.get('/admin/answer/:status', (context) =>
  renderAdminPage(context as unknown as AppContext, <p>Couldn't save.</p>, {
    status: Number(context.params.status),
  })
);

function stubAppQuery(t: TestContext) {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: {} }));
}

const page = async (path: string) => (await router.fetch(new URL(path, origin))).text();
const link = (html: string, href: string) =>
  html.match(new RegExp(`<a[^>]*href="${href}"[^>]*>`))?.[0];

describe('renderAdminPage', () => {
  it("renders the admin's document: title, stylesheet, and no RUM", async (t) => {
    stubAppQuery(t);
    const html = await page('/admin/user');
    assert.match(html, /<title>Users » Admin » High for This<\/title>/);
    assert.match(html, /<link rel="stylesheet" href="\/assets\/app\/styles\/public\/admin\.css/);
    assert.doesNotMatch(html, /public\/main\.css/);
    assert.doesNotMatch(html, /__OPENOBSERVE_RUM__/);
  });

  it('marks the section being viewed and lists its pages', async (t) => {
    stubAppQuery(t);
    const html = await page('/admin/user');
    assert.match(link(html, '/admin/user') ?? '', /aria-current="page"/);
    assert.ok(html.includes(translate('users.heading')));
    assert.ok(html.includes(translate('users.all')));
    assert.ok(html.includes(translate('users.add')));
    // In the sidebar, the current section's pages sit inline under it without a popover, while
    // every other section with pages is a popover for hovering (and narrow screens have neither)
    const lists = [...html.matchAll(/<ul\b[^>]*>[\s\S]*?<\/ul>/g)].map(([list]) => list);
    const openingTag = (list?: string) => list?.slice(0, list.indexOf('>')) ?? '';
    const sidebarUsers = lists.filter((list) => list.includes(translate('users.add')));
    const sidebarPosts = lists.filter((list) => list.includes(translate('posts.all')));
    assert.equal(sidebarUsers.length, 2);
    assert.equal(sidebarPosts.length, 2);
    assert.match(openingTag(sidebarUsers[0]), /data-current/);
    assert.doesNotMatch(openingTag(sidebarUsers[0]), /popover=/);
    assert.doesNotMatch(openingTag(sidebarPosts[0]), /data-current/);
    assert.match(openingTag(sidebarPosts[0]), /popover="auto"/);
    assert.doesNotMatch(openingTag(sidebarPosts[1]), /popover=/, 'narrow menu lists stay inline');
  });

  it('collapses the sidebar from a stored choice before first paint, and keeps it', async (t) => {
    stubAppQuery(t);
    const html = await page('/admin/user');
    assert.match(html, /<html[^>]*data-rmx-preserve-attrs="data-nav"/);
    assert.match(
      html,
      /localStorage\.getItem\('adminNavCollapsed'\)\)document\.documentElement\.dataset\.nav='collapsed'/
    );
    assert.match(html, /aria-expanded="true" aria-label="Collapse menu"/);
  });

  it("stays light when the public site's dark mode is on", async (t) => {
    stubAppQuery(t);
    const html = await page('/admin/user');
    // The site keeps its choice under this key and puts `dark` on <html>, which the admin has no
    // styles for
    assert.doesNotMatch(html, /darkMode/);
    assert.doesNotMatch(html, /classList/);
  });

  it('signs out with a posted form and a full page load, and opens the site in a new tab', async (t) => {
    stubAppQuery(t);
    const html = await page('/admin/user');
    assert.equal(link(html, '/admin/logout'), undefined, 'a link elsewhere could sign you out');
    assert.match(
      html,
      /<form method="post" action="\/admin\/logout" data-rmx-document[^>]*>\s*<button type="submit"/
    );
    assert.doesNotMatch(link(html, '/admin/passkeys') ?? '', /data-rmx-document/);
    assert.doesNotMatch(link(html, '/admin') ?? '', /data-rmx-document/);
    assert.match(link(html, '/') ?? '', /target="_blank"/);
  });

  // Remix's navigation changes the page that's showing into the next one, and what it keeps
  // holds on to what was typed, ticked and picked: the podcast settings opened with the site
  // settings' values in them.
  it("keys a page's content by its path, so only the same page keeps what was entered", async (t) => {
    stubAppQuery(t);
    const main = (html: string) => html.match(/<main\b[^>]*>/)?.[0];
    assert.match(main(await page('/admin/user')) ?? '', / data-rmx-key="\/admin\/user"/);
    assert.match(
      main(await page('/admin/user?search=a&deleted=2')) ?? '',
      / data-rmx-key="\/admin\/user"/,
      'the query is still the same page, as a list is after a delete'
    );
  });

  it('gives every page its own menu for narrow screens, so one left open is gone', async (t) => {
    stubAppQuery(t);
    const menu = (html: string) => html.match(/<details\b[^>]*>/)?.[0];
    assert.match(menu(await page('/admin/user')) ?? '', / data-rmx-key="\/admin\/user"/);
    assert.match(
      menu(await page('/admin/user?page=2')) ?? '',
      / data-rmx-key="\/admin\/user\?page=2"/
    );
  });

  // Remix's navigation turns away every answer of 500 and up, and left the page as it was: a
  // save that GraphQL failed showed nothing. The header says the page is the one to show.
  it('says a page that reports a server failure is still the page to show', async (t) => {
    stubAppQuery(t);
    const answer = (status: number) => router.fetch(new URL(`/admin/answer/${status}`, origin));
    for (const status of [500, 502, 503]) {
      const response = await answer(status);
      assert.equal(response.status, status);
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      assert.equal(response.headers.get('X-Show-Page'), '1', `a ${status}`);
      assert.match(await response.text(), /<p>Couldn't save\.<\/p>/);
    }
    // Remix shows these as they are
    for (const status of [200, 404, 422]) {
      const response = await answer(status);
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      assert.equal(response.headers.has('X-Show-Page'), false, `a ${status}`);
    }
  });

  it('has the notice for a post that gets no answer, showing nothing as served', async (t) => {
    stubAppQuery(t);
    const html = await page('/admin/user');
    // Its wording goes to the browser with the client entry
    assert.ok(html.includes(translate('admin.unanswered')));
    assert.match(html, /ui\/admin\/public\/unanswered/);
    assert.doesNotMatch(html, /role="alert"/);
  });

  it('shows a message for its query parameter, with a link that dismisses it', async (t) => {
    stubAppQuery(t);
    assert.doesNotMatch(await page('/admin/user'), /Deleted 2 users/);
    const html = await page('/admin/user?deleted=2&page=3');
    assert.match(html, /Deleted 2 users/);
    assert.match(html, /<a href="\/admin\/user\?page=3" aria-label="Dismiss"/);
  });
});

describe('renderAddPage and renderEditPage', () => {
  const button = (html: string) => html.match(/<button type="submit"[^>]*>([^<]*)<\/button>/)?.[1];
  // The page's own links, not the menu's
  const named = (html: string, href: string) =>
    html
      .slice(html.indexOf('<main'))
      .match(new RegExp(`<a[^>]*href="${href}"[^>]*>([^<]*)</a>`))?.[1];

  it("link to the section's list, and an edit page to its add page", async (t) => {
    stubAppQuery(t);
    const add = await page('/admin/artists/new');
    assert.match(add, /<h1[^>]*>Add Artist<\/h1>/);
    assert.equal(named(add, '/admin/artist'), 'All Artists');
    assert.equal(named(add, '/admin/artist/add'), undefined, 'the page is the add page');
    assert.equal(button(add), 'Add Artist');

    const edit = await page('/admin/artists/edit');
    assert.match(edit, /<h1[^>]*>Edit Artist<\/h1>/);
    assert.equal(named(edit, '/admin/artist'), 'All Artists');
    assert.equal(named(edit, '/admin/artist/add'), 'Add Artist');
    assert.equal(button(edit), 'Update Artist');
    assert.match(edit, /<input type="text" name="name" value="Wilco"/);
  });

  it('say "Update" on every edit page, with an add link only where there is an add page', async (t) => {
    const sections: AdminSection[] = [
      'artists',
      'cuisines',
      'establishments',
      'media',
      'neighborhoods',
      'podcasts',
      'posts',
      'shows',
      'users',
      'venues',
      'videos',
    ];
    for (const section of sections) {
      stubAppQuery(t);
      const html = await page(`/admin/${section}/edit`);
      assert.equal(button(html), translate(`${section}.update`), section);
      assert.ok(html.includes(translate(`${section}.all`)), section);
    }
    // Media's add page is its upload page; videos come from YouTube
    assert.equal(named(await page('/admin/media/edit'), '/admin/media/upload'), 'Add Media');
    assert.doesNotMatch(await page('/admin/videos/edit'), /Add Video/);
  });
});

// Deleting every row on the last page came back to that page, which said there was nothing
describe('pastLastPage', () => {
  const rows = (count: number, onPage: number) => ({
    count,
    edges: Array.from({ length: onPage }, (_, i) => ({ node: { id: String(i) } })),
  });
  const location = (url: string, connection: ReturnType<typeof rows>) =>
    pastLastPage(new URL(url, origin), connection)?.headers.get('location');

  it('goes to the last page, keeping the rest of the query', () => {
    assert.equal(
      location('/admin/artist?search=a&page=3&deleted=2', rows(40, 0)),
      '/admin/artist?search=a&page=2&deleted=2'
    );
    assert.equal(
      location('/admin/artist?page=2&deleted=1', rows(20, 0)),
      '/admin/artist?deleted=1'
    );
    // A list with nothing left has only its first page
    assert.equal(location('/admin/artist?page=2&deleted=1', rows(0, 0)), '/admin/artist?deleted=1');
  });

  it('leaves a page with rows, and the first page, where they are', () => {
    assert.equal(location('/admin/artist?page=2', rows(40, 20)), undefined);
    assert.equal(location('/admin/artist?deleted=1', rows(0, 0)), undefined);
    assert.equal(location('/admin/artist?page=next', rows(40, 0)), undefined);
  });
});
