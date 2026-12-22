// Starting the analytics SDK. It runs in a browser (`pnpm test:browser`), since the SDK loads as a
// script and names views for the page's location.
import type {
  RumEvent,
  RumEventDomainContext,
  RumInitConfiguration,
} from '@openobserve/browser-rum';
import * as assert from 'remix/assert';
import { describe, it, type TestContext } from 'remix/test';

import type { OpenObserveRumConfig } from '#/lib/rum.ts';

import { trackViews } from './rum-views.ts';
import { startRum } from './rum.ts';

// The SDK loads as this script, which does nothing: each test puts a stand-in for the SDK in its
// global itself
const emptyScript = URL.createObjectURL(new Blob([''], { type: 'text/javascript' }));

const config: OpenObserveRumConfig = {
  script: emptyScript,
  applicationId: 'application',
  clientToken: 'token',
  site: 'openobserve.example',
  organizationIdentifier: 'default',
  service: 'web',
  environment: 'test',
  version: '1',
  insecureHTTP: false,
  sessionSampleRate: 100,
  sessionReplaySampleRate: 0,
  traceSampleRate: 0,
};

/** A stand-in for the SDK, which keeps the names of the views it's asked to start. */
function standInSdk(t: TestContext, init: (options: RumInitConfiguration) => void = () => {}) {
  const views: string[] = [];
  window.O2_RUM = {
    init,
    startView: ({ name }: { name: string }) => views.push(name),
    startSessionReplayRecording() {},
  } as unknown as Window['O2_RUM'];
  t.after(() => {
    delete window.O2_RUM;
  });
  return views;
}

describe('startRum', () => {
  it('starts a view of the page the visit started on', async (t) => {
    const views = standInSdk(t);

    await startRum(
      config,
      trackViews(undefined, () => window.location.pathname)
    );

    assert.deepEqual(views, [window.location.pathname]);
  });

  it('replays every view in order and records subsequent navigations once', async (t) => {
    const views = standInSdk(t);
    const navigation = new EventTarget();
    let path = '/a';
    const tracker = trackViews(navigation, () => path);
    t.after(() => tracker.stop());
    const go = (next: string) => {
      path = next;
      navigation.dispatchEvent(new Event('navigatesuccess'));
    };
    go('/b');
    const ready = startRum(config, tracker);
    go('/a');
    await ready;
    go('/c');
    assert.deepEqual(views, ['/a', '/b', '/a', '/c']);
  });

  it('sends pages and fetches, but no event for each other file a page loads', async (t) => {
    let beforeSend: RumInitConfiguration['beforeSend'];
    standInSdk(t, (options) => ({ beforeSend } = options));
    await startRum(
      config,
      trackViews(undefined, () => '/')
    );
    const sends = (type: string, resource?: string) =>
      beforeSend?.({ type, resource: { type: resource } } as RumEvent, {} as RumEventDomainContext);
    for (const type of ['document', 'fetch', 'xhr']) assert.equal(sends('resource', type), true);
    for (const type of ['js', 'font', 'image']) assert.equal(sends('resource', type), false);
    assert.equal(sends('view'), true);
    assert.equal(sends('error'), true);
  });
});
