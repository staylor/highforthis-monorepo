import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isProbe, rejectProbes } from './probes.ts';

describe('isProbe', () => {
  it('matches what scanners ask for, regardless of case', () => {
    for (const pathname of [
      '/wp-login.php',
      '/WP-ADMIN/',
      '/xmlrpc.php',
      '/.env',
      '/.ENV.local',
      '/.git/config',
      '/api/.env',
      '/index.php/admin',
      '/backup.sql.gz',
      '/docker-compose.yml',
      '/app/config/parameters.yaml',
      '/config.json',
    ]) {
      assert.equal(isProbe(pathname), true, pathname);
    }
  });

  it('ignores normal site and API paths', () => {
    for (const pathname of [
      '/',
      '/shows',
      '/graphql',
      '/admin',
      '/post/wp-something',
      '/artist/st.-vincent',
      '/artist/nothing,nowhere.',
      '/podcast.xml',
      '/manifest.webmanifest',
      '/.well-known/apple-app-site-association',
      '/assets/app/styles/public/fonts/inter-latin.@3YpFdb.woff2',
      '/img/am/is1-ssl/600/image/thumb/Music115/v4/64/cover.jpg/600x600bb.webp',
    ]) {
      assert.equal(isProbe(pathname), false, pathname);
    }
  });

  it('turns probes away with 403 and lets normal requests pass', async () => {
    const middleware = rejectProbes();
    const blocked = await middleware({ url: new URL('http://localhost/.env') }, () => {
      throw new Error('should not call next');
    });
    assert.equal(blocked.status, 403);

    const allowed = await middleware(
      { url: new URL('http://localhost/shows') },
      () => new Response('ok')
    );
    assert.equal(allowed.status, 200);
  });

  it('turns away a URL with a NUL in it, but not one with the text %00', async () => {
    const status = async (path: string) =>
      (await rejectProbes()({ url: new URL(path, 'http://localhost') }, () => new Response('ok')))
        .status;
    assert.equal(await status('/artist/%00'), 400);
    assert.equal(await status('/search?q=wilco%00'), 400);
    assert.equal(await status('/search?q=%2500'), 200);
  });
});
