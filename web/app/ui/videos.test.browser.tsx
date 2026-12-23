import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { it } from 'remix/test';

import { routes } from '#/routes.ts';

import { AppProvider, type AppValue } from './app-context.tsx';
import { Videos } from './videos.tsx';

it('keeps the player visible when rotation hides its poster in the home preview', async (t) => {
  const viewport = window.frameElement as HTMLIFrameElement;
  const originalWidth = viewport.width;
  t.after(() => {
    viewport.width = originalWidth;
  });
  viewport.width = '390';

  const policy = document.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = "frame-src 'none'";
  document.head.append(policy);

  const app: AppValue = {
    t: ((key: string) => key) as AppValue['t'],
    locale: 'en',
    pages: routes,
    root: {} as AppValue['root'],
    pathname: '/',
  };
  const edges = Array.from({ length: 12 }, (_, index) => {
    const id = String(index);
    return {
      cursor: id,
      node: {
        id,
        dataId: id,
        slug: id,
        title: id,
        thumbnails: [],
        posterPath: null,
        aspectRatio: 3 / 4,
      },
    };
  });
  const view = render(
    <AppProvider value={app}>
      <Videos
        preview
        videos={{
          edges,
          count: edges.length,
          pageInfo: { hasNextPage: false, hasPreviousPage: false },
        }}
      />
    </AppProvider>
  );
  t.after(view.cleanup);
  const link = view.$('a[href="/video/9"]')!;
  const box = link.getBoundingClientRect();
  assert.ok(Math.abs(box.width / box.height - 3 / 4) < 0.01);
  await view.act(() => link.click());

  viewport.width = '844';
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const close = view.$('dialog button')!;
  assert.equal(link.getClientRects().length, 0);
  assert.ok(close.getBoundingClientRect().width > 0);
  assert.ok(view.$('dialog:modal'));
  await view.act(
    () =>
      new Promise<void>((resolve) => {
        view.$('dialog')!.addEventListener('close', () => resolve(), { once: true });
        close.click();
      })
  );
  assert.equal(view.$('dialog'), null);
});
