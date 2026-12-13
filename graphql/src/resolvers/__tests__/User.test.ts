import { and, ilike, ne, notInList } from 'remix/data-table';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sessions, userRoles, users } from '#/database/tables.ts';

import resolvers from '../User.ts';

const { db, tx } = vi.hoisted(() => ({
  db: { find: vi.fn(), transaction: vi.fn() },
  // A user and their roles are saved together or not at all
  tx: {
    exec: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    createMany: vi.fn(),
    deleteMany: vi.fn(),
    find: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock('#/database/db.ts', () => ({ default: db }));

const user = { id: 'user-1', email: 'scott@example.test', name: 'Scott' };

/** Resets the mocks: no user has the email yet, and the user is saved in a transaction */
function resetMocks() {
  vi.resetAllMocks();
  db.transaction.mockImplementation(async (save) => save(tx));
  tx.count.mockResolvedValue(0);
  tx.find.mockResolvedValue(user);
  db.find.mockResolvedValue(user);
  tx.update.mockResolvedValue(user);
}

describe("a user's roles", () => {
  beforeEach(resetMocks);

  const role = (name: string) => ({ id: expect.any(String), userId: 'user-1', name });

  // The roles were deleted, then saved again outside a transaction, and a role named twice broke
  // the save, which left the user with none, and an admin out of the admin
  it('are replaced in the same transaction as the user, each once', async () => {
    await resolvers.Mutation.updateUser(
      {},
      { id: 'user-1', input: { roles: ['admin', 'editor', 'admin'] } }
    );

    expect(tx.deleteMany).toHaveBeenCalledExactlyOnceWith(userRoles, {
      where: { userId: 'user-1' },
    });
    expect(tx.createMany).toHaveBeenCalledExactlyOnceWith(userRoles, [
      role('admin'),
      role('editor'),
    ]);
    expect(tx.update).toHaveBeenCalledWith(users, 'user-1', {}, expect.anything());
  });

  it('are kept when an update leaves them out', async () => {
    await resolvers.Mutation.updateUser({}, { id: 'user-1', input: { name: 'Scott T.' } });

    expect(tx.deleteMany).not.toHaveBeenCalled();
    expect(tx.createMany).not.toHaveBeenCalled();
  });

  it("are each given once to a new user, with the user's ID", async () => {
    await resolvers.Mutation.createUser(
      {},
      {
        input: {
          email: 'new@example.test',
          password: 'a long enough secret',
          roles: ['admin', 'admin'],
        },
      }
    );

    const [[, created]] = tx.create.mock.calls;
    expect(tx.createMany).toHaveBeenCalledExactlyOnceWith(userRoles, [
      { id: expect.any(String), userId: created.id, name: 'admin' },
    ]);
  });
});

// `pnpm db:reset-admin-password` asked for 12 characters, and the admin's form for any
describe("a user's password", () => {
  beforeEach(resetMocks);

  it('revokes existing sessions in the same transaction as the new password', async () => {
    await resolvers.Mutation.updateUser({}, { id: user.id, input: { password: 'a new password' } });

    expect(tx.update).toHaveBeenCalledBefore(tx.deleteMany);
    expect(tx.deleteMany).toHaveBeenCalledExactlyOnceWith(sessions, { where: { userId: user.id } });
  });

  it.each([
    [
      'given to a new user',
      () =>
        resolvers.Mutation.createUser(
          {},
          { input: { email: 'new@example.test', password: 'short' } }
        ),
    ],
    [
      'changed',
      () => resolvers.Mutation.updateUser({}, { id: 'user-1', input: { password: 'short' } }),
    ],
  ])('needs at least 12 characters when %s', async (_, save) => {
    await expect(save()).rejects.toMatchObject({
      message: 'Invalid input (password: A password needs at least 12 characters)',
      extensions: { code: 'BAD_USER_INPUT' },
    });
    expect(tx.create).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
  });
});

// Signing in matches an email whatever its case, so two users' emails mustn't differ only in case
describe("users' emails", () => {
  beforeEach(resetMocks);

  it("turns away a new user with another user's email in another case", async () => {
    tx.count.mockResolvedValue(1);

    await expect(
      resolvers.Mutation.createUser(
        {},
        { input: { email: ' Scott@Example.test ', password: 'a long enough secret' } }
      )
    ).rejects.toMatchObject({ message: 'Email already exists.' });
    expect(tx.count).toHaveBeenCalledWith(users, {
      where: ilike('email', 'Scott@Example.test'),
    });
    expect(tx.create).not.toHaveBeenCalled();
  });

  it("checks other users' emails, so a user can change the case of their own", async () => {
    await resolvers.Mutation.updateUser(
      {},
      { id: 'user-1', input: { email: 'Scott@example.test' } }
    );

    expect(tx.count).toHaveBeenCalledWith(users, {
      where: and(ilike('email', 'Scott@example.test'), ne('id', 'user-1')),
    });
    expect(tx.update).toHaveBeenCalledWith(
      users,
      'user-1',
      { email: 'Scott@example.test' },
      expect.anything()
    );
  });

  it("turns away a change to another user's email", async () => {
    tx.count.mockResolvedValue(1);

    await expect(
      resolvers.Mutation.updateUser({}, { id: 'user-1', input: { email: 'other@example.test' } })
    ).rejects.toMatchObject({ message: 'Email already exists.' });
    expect(tx.update).not.toHaveBeenCalled();
  });
});

// Without an admin, no one could sign in to the admin to make another
describe('the last admin', () => {
  beforeEach(resetMocks);

  /** How many admins there are besides the users a change is to */
  const otherAdmins = (count: number) =>
    tx.count.mockImplementation(async (table) => (table === userRoles ? count : 0));

  it("can't be deleted", async () => {
    otherAdmins(0);

    await expect(resolvers.Mutation.removeUser({}, { ids: ['user-1'] })).rejects.toMatchObject({
      message: "The site needs at least one admin, so the last one can't be deleted.",
    });
    expect(tx.exec).toHaveBeenCalledBefore(tx.count);
    expect(tx.count).toHaveBeenCalledWith(userRoles, {
      where: and({ name: 'admin' }, notInList('userId', ['user-1'])),
    });
    expect(tx.deleteMany).not.toHaveBeenCalled();
  });

  it("can't lose the admin role", async () => {
    otherAdmins(0);

    await expect(
      resolvers.Mutation.updateUser({}, { id: 'user-1', input: { roles: ['editor'] } })
    ).rejects.toMatchObject({
      message: 'The site needs at least one admin, so the last one keeps the admin role.',
    });
    expect(tx.update).not.toHaveBeenCalled();
  });

  it('can be deleted or lose the role while there is another', async () => {
    otherAdmins(1);

    await expect(resolvers.Mutation.removeUser({}, { ids: ['user-1'] })).resolves.toBeTruthy();
    await resolvers.Mutation.updateUser({}, { id: 'user-1', input: { roles: ['editor'] } });
    expect(tx.deleteMany).toHaveBeenCalledWith(sessions, { where: { userId: 'user-1' } });
    expect(tx.createMany).toHaveBeenCalledExactlyOnceWith(userRoles, [
      { id: expect.any(String), userId: 'user-1', name: 'editor' },
    ]);
  });
});
