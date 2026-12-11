import * as assert from 'remix/assert';
import { afterEach, beforeEach, describe, it } from 'remix/test';

import { testSecret, testSession, testToken } from './session.fixtures.ts';
import {
  adminSessionCookie,
  adminToken,
  assertSessionSecret,
  expiredAdminCookie,
} from './session.ts';

// A session without a token, which React Router signed with `testSecret` as it did testSession.
// remix/cookie neither percent-encodes the value it writes nor decodes the one it reads, so both
// are as React Router signed them, before it percent-encoded them.
const withoutToken = '__session=eyJmbGFzaCI6IngifQ==.gEHjeaPyLqG1OUb0/xQSQEwpQEQjI3ZtnRGccLK75GE';

describe('adminToken', () => {
  beforeEach(() => {
    process.env.TOKEN_SECRET = testSecret;
  });
  afterEach(() => {
    delete process.env.TOKEN_SECRET;
  });

  it('reads the token from a session cookie signed as React Router signed them', async () => {
    assert.equal(await adminToken(`theme=dark; ${testSession}`), testToken);
  });

  it('is null without a token, a cookie or a valid signature', async () => {
    assert.equal(await adminToken(withoutToken), null);
    assert.equal(await adminToken(null), null);
    assert.equal(await adminToken('theme=dark'), null);
    assert.equal(await adminToken(testSession.replace('0jvC', '1jvC')), null);
  });

  it('rejects a cookie signed with another secret', async () => {
    process.env.TOKEN_SECRET = 'other-secret';
    assert.equal(await adminToken(testSession), null);
  });

  it('memoizes cookie verification per Request', async () => {
    const request = new Request('http://localhost/', { headers: { cookie: testSession } });
    const first = adminToken(request);
    const second = adminToken(request);
    assert.equal(first, second);
    assert.equal(await first, testToken);
  });
});

describe('adminSessionCookie', () => {
  beforeEach(() => {
    process.env.TOKEN_SECRET = testSecret;
  });
  afterEach(() => {
    delete process.env.TOKEN_SECRET;
  });

  it('writes the token, signed as React Router signed it, for 12 hours', async () => {
    assert.equal(
      await adminSessionCookie(testToken),
      `${testSession}; HttpOnly; Max-Age=43200; Path=/; SameSite=Lax`
    );
  });

  it('is read back as the token', async () => {
    const cookie = (await adminSessionCookie('another-token')).split(';')[0];
    assert.equal(await adminToken(cookie), 'another-token');
  });

  it('is secure in production, as is signing out', async (t) => {
    // process.env takes only plain values, so the whole object is swapped for a copy
    t.mock.property(process, 'env', { ...process.env, NODE_ENV: 'production' });
    assert.match(await adminSessionCookie(testToken), /; Secure$/);
    assert.equal(
      await expiredAdminCookie(),
      '__session=; HttpOnly; Max-Age=0; Path=/; SameSite=Lax; Secure'
    );
  });

  it('is secure on Railway, whatever NODE_ENV says', async (t) => {
    t.mock.property(process, 'env', { ...process.env, RAILWAY_ENVIRONMENT_NAME: 'production' });
    assert.match(await adminSessionCookie(testToken), /; Secure$/);
  });
});

describe('assertSessionSecret', () => {
  it('stops a deployed server without TOKEN_SECRET from starting', () => {
    assert.throws(() => assertSessionSecret({ NODE_ENV: 'production' }), /TOKEN_SECRET/);
    assert.throws(
      () => assertSessionSecret({ NODE_ENV: 'production', TOKEN_SECRET: '   ' }),
      /TOKEN_SECRET/
    );
    assert.throws(
      () => assertSessionSecret({ RAILWAY_ENVIRONMENT_NAME: 'staging' }),
      /TOKEN_SECRET/
    );
  });

  it('lets development and tests sign with the development secret', () => {
    assertSessionSecret({ NODE_ENV: 'development' });
    assertSessionSecret({ NODE_ENV: 'test' });
    assertSessionSecret({ NODE_ENV: 'production', TOKEN_SECRET: 'set' });
  });
});
