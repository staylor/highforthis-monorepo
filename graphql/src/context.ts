import type { TableRow } from 'remix/data-table';

import type { userRoles, users } from '#/database/tables.ts';

/** A signed-in user, with their roles */
export type UserWithRoles = TableRow<typeof users> & { roles: TableRow<typeof userRoles>[] };

/** What every resolver gets: the user the request's token belongs to, if any */
export interface AppContext {
  authUser?: UserWithRoles;
}
