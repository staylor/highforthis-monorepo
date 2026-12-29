import {
  formActions,
  listAction,
  renderAddPage,
  renderAdminNotFound,
  renderEditPage,
  renderListPage,
  type AdminContext,
  type AdminEditContext,
  type AdminPageContext,
} from '#/actions/admin/render-page.tsx';
import type { SaveFailure } from '#/lib/admin/forms.ts';
import { getAdminT } from '#/lib/i18n.ts';
import { adminController } from '#/middleware/admin.ts';
import { routes } from '#/routes.ts';
import { TitleCell } from '#/ui/admin/list-table.tsx';

import { cuisineData, neighborhoodData, type TermData, type TermRow } from './terms-data.ts';

// The cuisines and the neighborhoods, which an establishment's form picks from. Their pages are the
// same: a list, and a form with a name.

function termPages(
  section: 'cuisines' | 'neighborhoods',
  editHref: (id: string) => string,
  data: TermData
) {
  const nameField = () => ({ label: getAdminT()('entity.name'), prop: 'name', required: true });

  const addPage = (context: AdminPageContext, failure?: SaveFailure) =>
    renderAddPage(context, section, { fields: [nameField()], failure });

  async function editPage(context: AdminEditContext, failure?: SaveFailure) {
    const term = await data.find({ gql: context.admin.gql, id: context.params.id });
    if (!term) {
      return renderAdminNotFound(context);
    }
    const slugField = { label: getAdminT()('entity.slug'), prop: 'slug', required: true };
    return renderEditPage(context, section, {
      fields: [nameField(), slugField],
      data: term,
      failure,
    });
  }

  return {
    list: {
      async index(context: AdminContext) {
        const t = getAdminT();
        const connection = await data.list({
          gql: context.admin.gql,
          searchParams: context.url.searchParams,
        });
        return renderListPage(context, section, {
          connection,
          columns: [
            {
              label: t('entity.name'),
              render: (term: TermRow) => (
                <TitleCell href={editHref(term.id)} title={term.name} id={term.id} />
              ),
            },
            { label: t('entity.slug'), render: (term: TermRow) => term.slug },
          ],
          refused: (count) => t(`${section}.deleteRefused`, { count }),
        });
      },
      action: listAction(data.remove),
    },
    add: formActions(addPage, data.create),
    edit: formActions(editPage, data.update),
  };
}

const { cuisines, neighborhoods } = routes.admin.establishments;

const cuisinePages = termPages('cuisines', (id) => cuisines.edit.index.href({ id }), cuisineData);
export const cuisinesList = adminController(cuisines.list, cuisinePages.list);
export const cuisinesAdd = adminController(cuisines.add, cuisinePages.add);
export const cuisinesEdit = adminController(cuisines.edit, cuisinePages.edit);

const neighborhoodPages = termPages(
  'neighborhoods',
  (id) => neighborhoods.edit.index.href({ id }),
  neighborhoodData
);
export const neighborhoodsList = adminController(neighborhoods.list, neighborhoodPages.list);
export const neighborhoodsAdd = adminController(neighborhoods.add, neighborhoodPages.add);
export const neighborhoodsEdit = adminController(neighborhoods.edit, neighborhoodPages.edit);
