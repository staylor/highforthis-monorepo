import type { openobserveRum } from '@openobserve/browser-rum';

import type { OpenObserveRumConfig } from '#/lib/rum.ts';

import type { trackViews } from './rum-views.ts';

// The SDK is loaded as its prebuilt bundle (see lib/openobserve-bundle.ts), which sets this
// global. Only its types are imported, so the asset server never serves the SDK's own modules.
declare global {
  interface Window {
    O2_RUM?: typeof openobserveRum;
  }
}

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.append(script);
  });
}

// Remix navigates with the browser's Navigation API rather than history.pushState, which the
// RUM SDK watches to start views. So views are started here: one for the page the visit started
// on and one after each navigation, which is what the admin dashboard counts as page views.
export async function startRum(config: OpenObserveRumConfig, views: ReturnType<typeof trackViews>) {
  await loadScript(config.script);
  const rum = window.O2_RUM;
  if (!rum) {
    throw new Error('The OpenObserve SDK loaded without setting its global');
  }

  rum.init({
    clientToken: config.clientToken,
    site: config.site,
    organizationIdentifier: config.organizationIdentifier,
    service: config.service,
    env: config.environment,
    version: config.version,
    apiVersion: 'v1',
    insecureHTTP: config.insecureHTTP,
    applicationId: config.applicationId,
    sessionSampleRate: config.sessionSampleRate,
    sessionReplaySampleRate: config.sessionReplaySampleRate,
    traceSampleRate: config.traceSampleRate,
    allowedTracingUrls: [window.location.origin],
    trackResources: true,
    trackLongTasks: true,
    trackUserInteractions: true,
    trackViewsManually: true,
    defaultPrivacyLevel: 'mask-user-input',
    // A page loads up to 100 files, and an event for each is more to upload than all else recorded
    beforeSend: (event) =>
      event.type !== 'resource' || ['document', 'fetch', 'xhr'].includes(event.resource.type),
  });

  if (config.sessionReplaySampleRate > 0) {
    rum.startSessionReplayRecording();
  }

  views.start((name) => rum.startView({ name }));
}
