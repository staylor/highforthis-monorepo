// The notice for a form's post that got no answer. It runs in a browser (`pnpm test:browser`),
// for the window it hears of navigations on. Remix's navigation tells the window of each one it
// takes, as the events sent here do.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { resolveFrame } from '#/actions/public/resolve-frame.ts';

import { Unanswered } from './unanswered.tsx';

const SAYS = 'We couldn’t confirm whether this went through. Check the result before trying again.';

function renderNotice(t: TestContext) {
  const view = render(<Unanswered says={SAYS} dismiss="Dismiss" />);
  t.after(view.cleanup);
  return {
    /** What the notice says, when it's showing. */
    says: () => view.$('[role="alert"]')?.textContent ?? null,
    dismiss: () => view.act(() => (view.$('button') as HTMLButtonElement).click()),
    /** A navigation Remix took, as its event tells the window of it. Gives what settles it. */
    async navigate(init: { method: string; formData?: FormData }) {
      const finished = Promise.withResolvers<AbortSignal>();
      // Nothing listens for a rejection until the notice does
      finished.promise.catch(() => {});
      await view.act(() => {
        window.dispatchEvent(
          Object.assign(new Event('rmx:navigation'), { ...init, finished: finished.promise })
        );
      });
      return {
        worked: () => view.act(() => finished.resolve(new AbortController().signal)),
        replaced: () => view.act(() => finished.resolve(AbortSignal.abort())),
        failed: () => view.act(() => finished.reject(new Error('Failed to resolve frame: 503'))),
      };
    },
  };
}

const post = () => ({ method: 'post', formData: new FormData() });

describe('Unanswered', () => {
  it('says nothing until a post fails', async (t) => {
    const { says, navigate } = renderNotice(t);
    assert.equal(says(), null);

    await (await navigate(post())).worked();
    assert.equal(says(), null);
    await (await navigate(post())).replaced();
    assert.equal(says(), null);
  });

  it('says that a post got no answer', async (t) => {
    const { says, navigate } = renderNotice(t);
    await (await navigate(post())).failed();
    assert.equal(says(), SAYS);
  });

  it("says nothing of a link that failed, which the browser's own load shows", async (t) => {
    const { says, navigate } = renderNotice(t);
    await (await navigate({ method: 'get' })).failed();
    assert.equal(says(), null);
  });

  it('says nothing of a post the server took and sent on, when the page after it fails', async (t) => {
    const answer = new Response('Something went wrong', { status: 500 });
    Object.defineProperties(answer, {
      redirected: { value: true },
      url: { value: new URL('/admin/artist/a1', location.href).href },
    });
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => answer) as typeof fetch;
    t.after(() => {
      globalThis.fetch = realFetch;
    });
    const formData = new FormData();
    await assert.rejects(() =>
      Promise.resolve(resolveFrame('/admin/artist/add', { method: 'post', formData }))
    );

    const { says, navigate } = renderNotice(t);
    await (await navigate({ method: 'post', formData })).failed();
    assert.equal(says(), null);
  });

  it('goes when the next navigation starts', async (t) => {
    const { says, navigate } = renderNotice(t);
    await (await navigate(post())).failed();
    assert.equal(says(), SAYS);

    const again = await navigate(post());
    assert.equal(says(), null);
    // And comes back if that one gets no answer either
    await again.failed();
    assert.equal(says(), SAYS);
  });

  it('goes when it is dismissed', async (t) => {
    const { says, dismiss, navigate } = renderNotice(t);
    await (await navigate(post())).failed();
    await dismiss();
    assert.equal(says(), null);
  });
});
