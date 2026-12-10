// What happens to a navigation that Remix couldn't show in place. It runs in a browser
// (`pnpm test:browser`), for the events and form data it goes by, with stand-ins for the window
// it would load pages in and for `window.navigation`.
import * as assert from 'remix/assert';
import type { NavigationEvent } from 'remix/component';
import { describe, it, type TestContext } from 'remix/test';

import { loadFailedPages, unanswered } from './failed-navigation.ts';
import { resolveFrame } from './resolve-frame.ts';

/** A window that keeps what it was asked to load, and a stand-in for its `navigation`. */
function page() {
  const events = new EventTarget();
  const navigation = new EventTarget();
  const loads: string[] = [];
  loadFailedPages(navigation, {
    addEventListener: events.addEventListener.bind(events) as Window['addEventListener'],
    location: {
      reload: () => loads.push('reload'),
      replace: (url) => loads.push(`replace ${url}`),
    },
  });
  // After Remix's place in the queue: what Remix would hear
  let heard = 0;
  navigation.addEventListener('navigate', () => {
    heard += 1;
  });

  return {
    loads,
    /** How many of these navigations Remix heard of. */
    remixHears(count: number) {
      heard = 0;
      for (let index = 0; index < count; index += 1) {
        navigation.dispatchEvent(new Event('navigate'));
      }
      return heard;
    },
    /** The page shown again: out of the browser's cache of pages that were left, or not. */
    shownAgain(persisted: boolean) {
      events.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
    },
    /** A navigation Remix took, as its event tells of it. Gives the event and what settles it. */
    navigate(init: { method: string; formData?: FormData }) {
      const finished = Promise.withResolvers<AbortSignal>();
      const event = Object.assign(new Event('rmx:navigation'), {
        ...init,
        finished: finished.promise,
      }) as unknown as NavigationEvent;
      events.dispatchEvent(event);
      /** Lets the listeners hear of how it settled. */
      const heardBy = () => new Promise((resolve) => setTimeout(resolve));
      return {
        event,
        async worked() {
          finished.resolve(new AbortController().signal);
          await heardBy();
        },
        async replaced() {
          finished.resolve(AbortSignal.abort());
          await heardBy();
        },
        async failed() {
          finished.reject(new Error('Failed to resolve frame: 500'));
          await heardBy();
        },
      };
    },
  };
}

/**
 * Posts a form through the resolver to a server that takes the post, sends it on to `address`
 * and fails that page. Gives the form data that was posted.
 */
async function sentOn(t: TestContext, address: string) {
  const answer = new Response('Something went wrong', { status: 500 });
  Object.defineProperties(answer, { redirected: { value: true }, url: { value: address } });
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => answer) as typeof fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  const formData = new FormData();
  await assert.rejects(() =>
    Promise.resolve(resolveFrame('/admin/artist/add', { method: 'post', formData }))
  );
  return formData;
}

describe('loadFailedPages', () => {
  it("loads a link's page in full when navigation couldn't show it", async () => {
    const { loads, navigate } = page();
    await navigate({ method: 'get' }).failed();
    assert.deepEqual(loads, ['reload']);
  });

  it('leaves a navigation that worked, or that another replaced', async () => {
    const { loads, navigate } = page();
    await navigate({ method: 'get' }).worked();
    await navigate({ method: 'get' }).replaced();
    await navigate({ method: 'post', formData: new FormData() }).worked();
    assert.deepEqual(loads, []);
  });

  it('leaves a post that got no answer on its page', async () => {
    const { loads, navigate } = page();
    const post = navigate({ method: 'post', formData: new FormData() });
    await post.failed();
    assert.deepEqual(loads, []);
    assert.equal(unanswered(post.event), true);
  });

  it('goes on to the page a post was sent on to, when that page fails', async (t) => {
    const address = new URL('/admin/artist/a1?message=updated', location.href).href;
    const formData = await sentOn(t, address);
    const { loads, navigate } = page();

    const post = navigate({ method: 'post', formData });
    await post.failed();
    assert.deepEqual(loads, [`replace ${address}`]);
    assert.equal(unanswered(post.event), false);
  });

  it('keeps Remix from taking the load for its own', async () => {
    const { navigate, remixHears } = page();
    assert.equal(remixHears(2), 2);

    await navigate({ method: 'get' }).failed();
    assert.equal(remixHears(2), 0);
  });

  it('loads a page once, whatever fails after', async () => {
    const { loads, navigate } = page();
    await navigate({ method: 'get' }).failed();
    await navigate({ method: 'get' }).failed();
    assert.deepEqual(loads, ['reload']);
  });

  // Back, after the page that was loaded in full: the browser can show this one as it was left
  it("lets Remix navigate again in a page that comes back from the browser's cache", async () => {
    const { loads, navigate, remixHears, shownAgain } = page();
    await navigate({ method: 'get' }).failed();
    shownAgain(false);
    assert.equal(remixHears(1), 0);

    shownAgain(true);
    assert.equal(remixHears(1), 1);
    await navigate({ method: 'get' }).failed();
    assert.deepEqual(loads, ['reload', 'reload']);
  });
});

describe('unanswered', () => {
  it("isn't a link, whose address can be asked for again", () => {
    const { navigate } = page();
    assert.equal(unanswered(navigate({ method: 'get' }).event), false);
  });
});
