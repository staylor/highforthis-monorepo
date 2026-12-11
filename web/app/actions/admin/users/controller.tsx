import { createController } from 'remix/router';

import {
  formActions,
  listAction,
  renderAddPage,
  renderAdminNotFound,
  renderEditPage,
  renderListPage,
  type AdminEditContext,
  type AdminPageContext,
} from '#/actions/admin/render-page.tsx';
import type { SaveFailure } from '#/lib/admin/forms.ts';
import { getAdminT } from '#/lib/i18n.ts';
import { requireAdmin, sameOrigin } from '#/middleware/admin.ts';
import { routes } from '#/routes.ts';
import type { User } from '#/types/graphql.ts';
import type { Field } from '#/ui/admin/form.tsx';
import { TitleCell } from '#/ui/admin/list-table.tsx';

import { createUser, deleteUsers, loadUser, loadUsers, updateUser } from './data.ts';

// Each form route has its own controller, since controller middleware doesn't apply to nested
// route maps.

const users = routes.admin.users;

function userFields(): Field[] {
  const t = getAdminT();
  return [
    { label: t('users.name'), prop: 'name' },
    {
      label: t('users.email'),
      prop: 'email',
      inputType: 'email',
      required: true,
      autoComplete: false,
    },
    { label: t('users.password'), prop: 'password', inputType: 'password', autoComplete: false },
    { label: t('users.bio'), prop: 'bio', type: 'textarea' },
    {
      label: t('users.roles.label'),
      prop: 'roles',
      type: 'select',
      choices: [
        { label: t('users.roles.admin'), value: 'admin' },
        { label: t('users.roles.editor'), value: 'editor' },
      ],
      multiple: true,
    },
  ];
}

export const usersList = createController(users.list, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: {
    async index(context) {
      const t = getAdminT();
      const { users: connection } = await loadUsers({
        gql: context.admin.gql,
        searchParams: context.url.searchParams,
      });
      const columns = [
        {
          label: t('users.name'),
          render: (user: User) => (
            <TitleCell
              href={users.edit.index.href({ id: user.id })}
              title={user.name}
              id={user.id}
            />
          ),
        },
      ];

      return renderListPage(context, 'users', {
        connection,
        columns,
        refused: (count) => t('users.deleteRefused', { count }),
      });
    },

    action: listAction(deleteUsers),
  },
});

function addPage(context: AdminPageContext, failure?: SaveFailure) {
  return renderAddPage(context, 'users', { fields: userFields(), failure });
}

export const usersAdd = createController(users.add, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: formActions(addPage, createUser),
});

async function editPage(context: AdminEditContext, failure?: SaveFailure) {
  const { user } = await loadUser({ gql: context.admin.gql, id: context.params.id });
  if (!user) {
    return renderAdminNotFound(context);
  }
  return renderEditPage(context, 'users', { fields: userFields(), data: user, failure });
}

export const usersEdit = createController(users.edit, {
  middleware: [sameOrigin(), requireAdmin()],
  actions: formActions(editPage, updateUser),
});
