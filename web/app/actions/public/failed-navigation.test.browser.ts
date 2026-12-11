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
  const dispatch = (info?: unknown) =>
    navigation.dispatchEvent(Object.assign(new Event('navigate'), { info }));
  loadFailedPages(
    {
      addEventListener: navigation.addEventListener.bind(navigation),
      reload(options) {
        loads.push('reload');
        dispatch(options?.info);
        return {};
      },
      navigate(url, options) {
        loads.push(`${options?.history} ${url}`);
        dispatch(options?.info);
        return {};
      },
    },
    events
  );
  // After Remix's place in the queue: what Remix would hear
  let heard = 0;
  navigation.addEventListener('navigate', () => {
    heard += 1;
  });

  return {
    loads,
    dispatch,
    remixHeard: () => heard,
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
    const { loads, navigate, remixHeard } = page();

    const post = navigate({ method: 'post', formData });
    await post.failed();
    assert.deepEqual(loads, [`replace ${address}`]);
    assert.equal(remixHeard(), 0);
    assert.equal(unanswered(post.event), false);
  });

  it('bypasses Remix only for the fallback, even when the document stays open', async () => {
    const { loads, navigate, dispatch, remixHeard } = page();
    await navigate({ method: 'get' }).failed();
    assert.equal(remixHeard(), 0);

    dispatch();
    assert.equal(remixHeard(), 1);
    await navigate({ method: 'get' }).failed();
    assert.deepEqual(loads, ['reload', 'reload']);
    assert.equal(remixHeard(), 1);
  });
});

describe('unanswered', () => {
  it("isn't a link, whose address can be asked for again", () => {
    const { navigate } = page();
    assert.equal(unanswered(navigate({ method: 'get' }).event), false);
  });
});
