import { ApolloServer } from '@apollo/server';
import bcrypt from 'bcryptjs';
import { ilike } from 'remix/data-table';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '#/app.ts';
import { authHandler, signToken } from '#/authentication.ts';
import type { AppContext, UserWithRoles } from '#/context.ts';
import { sessions } from '#/database/tables.ts';

const db = vi.hoisted(() => ({
  count: vi.fn(),
  create: vi.fn(),
  deleteMany: vi.fn(),
  exec: vi.fn(),
  find: vi.fn(),
  findMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('#/database/db.ts', () => ({ default: db }));
vi.mock('#/database/tables.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#/database/tables.ts')>()),
  newId: () => 'session-2',
}));

const admin = {
  id: 'admin-1',
  email: 'admin@example.test',
  name: 'Admin',
  hash: bcrypt.hashSync('secret', 4),
  roles: [{ id: 'role-admin', name: 'admin', userId: 'admin-1' }],
} as UserWithRoles;

let server: ApolloServer<AppContext>;
let app: ReturnType<typeof createApp>;

const request = (path: string, init?: RequestInit) =>
  app.fetch(new Request(`http://localhost${path}`, init));
const bearer = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });
const signIn = (email: string, password: string) =>
  request('/auth', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
    headers: { 'Content-Type': 'application/json' },
  });

describe('authentication', () => {
  beforeAll(async () => {
    server = new ApolloServer<AppContext>({ typeDefs: 'type Query { ok: Boolean }' });
    await server.start();
    app = createApp(server);
  });

  beforeEach(() => {
    vi.resetAllMocks();
    db.transaction.mockImplementation((run) => run(db));
    db.exec.mockResolvedValue({ rows: [{ hash: admin.hash }] });
    db.count.mockResolvedValue(1);
    // The users the sign-in's ILIKE pattern finds: Postgres matches an email whatever its case,
    // and takes İ for i
    db.findMany.mockImplementation(async (_table, { where }: { where: { value: string } }) =>
      where.value.replaceAll('İ', 'i').toLowerCase() === admin.email ? [admin] : []
    );
    // The admin's one live session
    db.find.mockImplementation(async (_table, id: string) =>
      id === 'session-1'
        ? {
            id: 'session-1',
            userId: admin.id,
            expiresAt: new Date(Date.now() + 60_000),
            user: admin,
          }
        : null
    );
  });

  afterAll(() => server.stop());

  describe('tokens', () => {
    it('are good while their session is', async () => {
      expect(
        (await request('/auth/session', bearer(signToken(admin.id, 'session-1')))).status
      ).toBe(200);
      const ended = signToken(admin.id, 'session-gone');
      expect((await request('/auth/session', bearer(ended))).status).toBe(401);
    });

    it("aren't good for another user's session, or once it has expired", async () => {
      expect(
        (await request('/auth/session', bearer(signToken('someone-else', 'session-1')))).status
      ).toBe(401);
      db.find.mockResolvedValue({
        id: 'session-1',
        userId: admin.id,
        expiresAt: new Date(Date.now() - 1),
        user: admin,
      });
      expect(
        (await request('/auth/session', bearer(signToken(admin.id, 'session-1')))).status
      ).toBe(401);
    });

    it('from before sessions were kept are refused', async () => {
      const { default: jsonwebtoken } = await import('jsonwebtoken');
      const legacy = jsonwebtoken.sign({ userId: admin.id }, 'test', { expiresIn: '12h' });

      expect((await request('/auth/session', bearer(legacy))).status).toBe(401);
    });
  });

  describe('POST /auth/signout', () => {
    it("deletes the token's session, leaving the user's others", async () => {
      const response = await request('/auth/signout', {
        method: 'POST',
        ...bearer(signToken(admin.id, 'session-1')),
      });

      expect(response.status).toBe(204);
      expect(db.deleteMany).toHaveBeenCalledWith(sessions, {
        where: { id: 'session-1', userId: admin.id },
      });
    });

    it('refuses a signed-out request', async () => {
      expect((await request('/auth/signout', { method: 'POST' })).status).toBe(401);
      expect(db.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('signing in', () => {
    it('saves a session for 12 hours and answers a token for it', async () => {
      const response = await signIn(admin.email, 'secret');
      const { token } = await response.json();

      expect(db.create).toHaveBeenCalledWith(sessions, {
        id: 'session-2',
        userId: admin.id,
        expiresAt: expect.any(Date),
      });
      const [[, session]] = db.create.mock.calls;
      expect(session.expiresAt.getTime() - Date.now()).toBeGreaterThan(11.9 * 60 * 60 * 1000);
      const { default: jsonwebtoken } = await import('jsonwebtoken');
      expect(jsonwebtoken.decode(token)).toEqual(
        expect.objectContaining({ userId: admin.id, sid: 'session-2' })
      );
    });

    it('refuses a password that changed during sign-in', async () => {
      db.exec.mockResolvedValue({ rows: [{ hash: 'new hash' }] });

      expect((await signIn(admin.email, 'secret')).status).toBe(401);
      expect(db.create).not.toHaveBeenCalled();
    });
  });

  describe('POST /auth', () => {
    it('answers an unknown email as it does a wrong password, after checking a password', async () => {
      const compare = vi.spyOn(bcrypt, 'compare');

      const response = await signIn('nobody@example.test', 'secret');

      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ error: 'Wrong email or password' });
      expect(compare).toHaveBeenCalledTimes(1);
      compare.mockRestore();
    });

    it('finds the email whatever its case, without the spaces around it', async () => {
      const response = await signIn('  Admin@Example.TEST ', 'secret');

      expect(response.status).toBe(200);
      expect(db.findMany).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          where: ilike('email', 'Admin@Example.TEST'),
          orderBy: ['createdAt', 'asc'],
        })
      );
    });

    // Postgres finds the admin by it, but failures are counted by the email in lowercase here,
    // where İ isn't i: taking it would give the admin's email five more tries
    it("doesn't take an email Postgres matches by a letter that isn't the same here", async () => {
      const response = await signIn('admİn@example.test', 'secret');

      expect(response.status).toBe(401);
      expect(db.create).not.toHaveBeenCalled();
    });

    it('answers 400 without an email and password', async () => {
      const response = await request('/auth', {
        method: 'POST',
        body: JSON.stringify({ email: '' }),
        headers: { 'Content-Type': 'application/json' },
      });

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ error: 'Email and password are required' });
    });

    it('turns an email away after 5 failures, even with the right password', async () => {
      const email = 'locked@example.test';
      db.findMany.mockResolvedValue([{ ...admin, email }]);
      for (let i = 0; i < 5; i++) {
        expect((await signIn(email, 'wrong')).status).toBe(401);
      }

      const response = await signIn(email.toUpperCase(), 'secret');

      expect(response.status).toBe(429);
      expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
    });

    it('counts sign-ins sent at once as they start, so they can’t all get past the limit', async () => {
      const responses = await Promise.all(
        Array.from({ length: 20 }, () => signIn('burst@example.test', 'wrong'))
      );
      const statuses = responses.map((response) => response.status);

      expect(statuses.filter((status) => status === 401)).toHaveLength(5);
      expect(statuses.filter((status) => status === 429)).toHaveLength(15);
    });

    it('checks one password at a time, however many sign-ins arrive at once', async () => {
      let underWay = 0;
      let most = 0;
      const compare = vi.spyOn(bcrypt, 'compare').mockImplementation(async () => {
        underWay += 1;
        most = Math.max(most, underWay);
        await new Promise((resolve) => setTimeout(resolve, 5));
        underWay -= 1;
        return false;
      });

      await Promise.all(
        ['one', 'two', 'three'].map((name) => signIn(`${name}@example.test`, 'wrong'))
      );

      expect(compare).toHaveBeenCalledTimes(3);
      expect(most).toBe(1);
      compare.mockRestore();
    });

    it('turns sign-ins away while ten are in line, without counting them against their email', async () => {
      const users = db.findMany.getMockImplementation()!;
      const held = Promise.withResolvers<void>();
      db.findMany.mockImplementation(async (...found) => {
        await held.promise;
        return users(...found);
      });
      // Called as the router would: each is in line by the time its call returns
      const inLine = Array.from({ length: 10 }, (_, i) =>
        authHandler({ body: { email: `nobody-${i}@example.test`, password: 'wrong' } })
      );

      // One more than the tries an email gets
      for (let i = 0; i < 6; i++) {
        const refused = await authHandler({ body: { email: admin.email, password: 'secret' } });
        expect(refused.status).toBe(429);
        expect(refused.headers.get('retry-after')).toBe('1');
      }

      held.resolve();
      const statuses = (await Promise.all(inLine)).map((response) => response.status);
      expect(statuses).toEqual(Array(10).fill(401));
      expect((await signIn(admin.email, 'secret')).status).toBe(200);
    });

    // Set before new passwords had to fit in the 72 bytes bcrypt reads
    it('takes a password longer than 72 bytes that was set as one', async () => {
      const long = 'correct horse battery staple, '.repeat(3);
      expect(Buffer.byteLength(long)).toBeGreaterThan(72);
      const hash = bcrypt.hashSync(long, 4);
      db.findMany.mockResolvedValue([{ ...admin, hash }]);
      db.exec.mockResolvedValue({ rows: [{ hash }] });

      expect((await signIn(admin.email, long)).status).toBe(200);
    });

    it('starts counting again after a success', async () => {
      for (let i = 0; i < 4; i++) {
        await signIn(admin.email, 'wrong');
      }
      expect((await signIn(admin.email, 'secret')).status).toBe(200);
      expect((await signIn(admin.email, 'wrong')).status).toBe(401);
    });
  });
});
