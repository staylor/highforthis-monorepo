import {
  and,
  ilike,
  inList,
  ne,
  notInList,
  sql,
  type Database,
  type TableRow,
} from 'remix/data-table';

import { endSessions } from '#/authentication.ts';
import db from '#/database/db.ts';
import { anyContaining, matching } from '#/database/search.ts';
import type { Loaded } from '#/database/tables.ts';
import { newId, userRoleRows, userRoles, users } from '#/database/tables.ts';
import { hashPassword } from '#/passwords.ts';
import type { Resolvers } from '#types/graphql.ts';

import { parseConnection } from './utils/collection.ts';
import { badInput, parseInput, resolveJoin, unique } from './utils/helpers.ts';
import { createUserSchema, updateUserSchema } from './validations.ts';

/**
 * Users with this email, whatever its case. Signing in matches an email whatever its case, so two
 * users' emails mustn't differ only in case.
 */
const withEmail = (email: string) => ilike('email', matching(email));

const userIncludes = { roles: userRoleRows };

/**
 * Whether anyone besides these users is an admin. Without an admin, no one could sign in to the
 * admin to make another, so the last one can't be deleted or lose the role.
 */
async function adminsBesides(database: Database, userIds: string[]) {
  // Admin removals must take turns even when they affect different users.
  await database.exec(sql`lock table "UserRole" in share row exclusive mode`);
  return (
    (await database.count(userRoles, {
      where: and({ name: 'admin' }, notInList('userId', userIds)),
    })) > 0
  );
}

/** A user, with their roles when their query loaded them */
export type UserSource = TableRow<typeof users> & { roles?: Loaded<typeof userRoleRows> };

const resolvers = {
  User: {
    roles(user) {
      return resolveJoin(user.roles, 'name', () =>
        db.findMany(userRoles, { where: { userId: user.id } })
      );
    },
  },
  Query: {
    async users(_, args) {
      const { search, ...connectionArgs } = args;
      let query = db.query(users);
      if (search) {
        query = query.where(anyContaining(search, ['name', 'email', 'bio']));
      }
      return parseConnection(
        query,
        query.with(userIncludes).orderBy('name', 'asc').orderBy('id', 'asc'),
        connectionArgs
      );
    },

    user(_, { id }) {
      return db.find(users, id, { with: userIncludes });
    },
  },
  Mutation: {
    async createUser(_, { input }) {
      const { password, roles, email, ...fields } = parseInput(createUserSchema, input);
      if (!email || !password) {
        throw badInput('Email and Password are required.');
      }
      const hash = await hashPassword(password);
      const id = newId();
      const names = unique(roles ?? []);
      await db.transaction(async (tx) => {
        const exists = await tx.count(users, { where: withEmail(email) });
        if (exists) {
          throw badInput('Email already exists.');
        }
        await tx.create(users, { ...fields, id, email, hash });
        if (names.length) {
          await tx.createMany(
            userRoles,
            names.map((name) => ({ id: newId(), userId: id, name }))
          );
        }
      });
      return db.find(users, id, { with: userIncludes });
    },

    async updateUser(_, { id, input }) {
      const { password, roles, ...fields } = parseInput(updateUserSchema, input);
      const values: Partial<TableRow<typeof users>> = { ...fields };
      if (password) {
        values.hash = await hashPassword(password);
      }

      const losingAdmin = roles !== undefined && !roles?.includes('admin');
      const updated = await db.transaction(async (tx) => {
        const user = await tx.find(users, id);
        if (!user) throw badInput('User not found');

        // Another user's, that is: changing the case of one's own email is fine
        if (fields.email) {
          const exists = await tx.count(users, {
            where: and(withEmail(fields.email), ne('id', id)),
          });
          if (exists) {
            throw badInput('Email already exists.');
          }
        }

        if (losingAdmin && !(await adminsBesides(tx, [id]))) {
          throw badInput(
            'The site needs at least one admin, so the last one keeps the admin role.'
          );
        }

        if (roles !== undefined) {
          const names = unique(roles ?? []);
          await tx.deleteMany(userRoles, { where: { userId: id } });
          if (names.length) {
            await tx.createMany(
              userRoles,
              names.map((name) => ({ id: newId(), userId: id, name }))
            );
          }
        }
        return tx.update(users, id, values, { with: userIncludes });
      });
      if (password || losingAdmin) {
        // A new password or losing the admin role ends the user's sessions everywhere
        await endSessions(id);
      }
      return updated;
    },

    async removeUser(_, { ids }) {
      await db.transaction(async (tx) => {
        if (!(await adminsBesides(tx, ids))) {
          throw badInput("The site needs at least one admin, so the last one can't be deleted.");
        }
        await tx.deleteMany(users, { where: inList('id', ids) });
      });
      return true;
    },
  },
} satisfies Resolvers;

export default resolvers;
