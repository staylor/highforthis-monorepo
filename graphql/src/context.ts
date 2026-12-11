import type { TableRow } from 'remix/data-table';

import type { userRoles, users } from '#/database/tables.ts';
import type { ResolversParentTypes, ShowEntityType } from '#types/graphql.ts';

/** A signed-in user, with their roles */
export type UserWithRoles = TableRow<typeof users> & { roles: TableRow<typeof userRoles>[] };

/** What every resolver gets: the user the request's token belongs to, if any */
export interface AppContext {
  authUser?: UserWithRoles;
  /** The rankings this request has asked for, so the leaders and the full list share one query */
  showRankings?: Partial<Record<ShowEntityType, Promise<ResolversParentTypes['ShowStat'][]>>>;
}
