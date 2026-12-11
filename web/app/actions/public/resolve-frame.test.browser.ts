// Which of the server's answers Remix's navigation shows. It runs in a browser
// (`pnpm test:browser`), for the document Remix resolves addresses against, with the server's
// answers given here.
import * as assert from 'remix/assert';
import { describe, it, type TestContext } from 'remix/test';

import { resolveFrame, sentOnTo, SHOW_PAGE } from './resolve-frame.ts';

const page = (status: number, headers: Record<string, string> = {}) =>
  new Response(`<!doctype html><title>${status}</title><p>Page ${status}</p>`, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', ...headers },
  });

/** Answers every request with `answer`, or fails it, and keeps what was asked. */
function server(t: TestContext, answer: Response | Error) {
  const asked: { url: string; init: RequestInit }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    asked.push({ url: String(input), init: init ?? {} });
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  return asked;
}

describe('resolveFrame', () => {
  it('asks for a page as Remix does, and shows the answer', async (t) => {
    const answer = page(200);
    const asked = server(t, answer);

    assert.equal(await resolveFrame('/admin/venue?page=2'), answer);
    assert.equal(asked.length, 1);
    assert.equal(asked[0].url, new URL('/admin/venue?page=2', document.baseURI).href);
    assert.equal(new Headers(asked[0].init.headers).get('X-Remix-Frame'), 'true');
    assert.equal(asked[0].init.mode, 'same-origin');
  });

  it('shows the page of a request the server turned down, as Remix does', async (t) => {
    const answer = page(422);
    server(t, answer);
    assert.equal(await resolveFrame('/admin/venue/add'), answer);
  });

  it("shows a failure's page when the server says it's one to show", async (t) => {
    const answer = page(502, { [SHOW_PAGE]: '1' });
    const asked = server(t, answer);
    const formData = new FormData();
    formData.set('name', 'Bowery Ballroom');

    const shown = await resolveFrame('/admin/venue/add', { method: 'post', formData });
    assert.equal(shown, answer);
    // The form is posted as Remix posts it
    assert.equal(asked[0].init.method, 'post');
    assert.equal(String(asked[0].init.body), 'name=Bowery+Ballroom');
    // And the page is still there to read
    assert.match(await answer.text(), /Page 502/);
  });

  it("turns away a failure that isn't a page to show", async (t) => {
    // The site's own error page, or a proxy's: a page, but not the one that was asked for
    server(t, page(500));
    await assert.rejects(() => Promise.resolve(resolveFrame('/admin/venue')), /500/);
  });

  it('turns away a failure with no page at all', async (t) => {
    server(t, new Response('Unable to validate the admin session', { status: 503 }));
    await assert.rejects(() => Promise.resolve(resolveFrame('/admin/venue')), /503/);
  });

  it('turns away a non-HTML failure even when it carries the show-page header', async (t) => {
    server(t, new Response('Bad Gateway', { status: 502, headers: { [SHOW_PAGE]: '1' } }));
    await assert.rejects(() => Promise.resolve(resolveFrame('/admin/venue')), /502/);
  });

  it("fails when the server can't be reached", async (t) => {
    server(t, new TypeError('Failed to fetch'));
    await assert.rejects(() => Promise.resolve(resolveFrame('/admin/venue')), /Failed to fetch/);
  });
});

describe('sentOnTo', () => {
  /** An answer that came from somewhere the server sent the request on to. */
  const from = (answer: Response, address: string) =>
    Object.defineProperties(answer, { redirected: { value: true }, url: { value: address } });

  it('has where the server sent a post on to, even when that page fails', async (t) => {
    const address = new URL('/admin/venue/v1?message=updated', document.baseURI).href;
    server(t, from(page(500), address));
    const formData = new FormData();

    await assert.rejects(() =>
      Promise.resolve(resolveFrame('/admin/venue/add', { method: 'post', formData }))
    );
    assert.equal(sentOnTo(formData), address);
  });

  it('has nothing when a redirected response carries no address', async (t) => {
    server(t, from(page(500), ''));
    const formData = new FormData();

    await assert.rejects(() =>
      Promise.resolve(resolveFrame('/admin/venue/add', { method: 'post', formData }))
    );
    assert.equal(sentOnTo(formData), undefined);
  });

  it('has nothing for a post the server answered itself, or for a link', async (t) => {
    server(t, page(502));
    const formData = new FormData();

    await assert.rejects(() =>
      Promise.resolve(resolveFrame('/admin/venue/add', { method: 'post', formData }))
    );
    assert.equal(sentOnTo(formData), undefined);
    assert.equal(sentOnTo(undefined), undefined);
  });
});
