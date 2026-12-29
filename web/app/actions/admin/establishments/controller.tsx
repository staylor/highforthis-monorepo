import {
  formActions,
  listAction,
  renderAddPage,
  renderAdminNotFound,
  renderEditPage,
  renderListPage,
  type AdminContext,
  type AdminEditContext,
} from '#/actions/admin/render-page.tsx';
import { submittedGroup, type SaveFailure } from '#/lib/admin/forms.ts';
import { getAdminT, type TFunction } from '#/lib/i18n.ts';
import { adminController } from '#/middleware/admin.ts';
import { routes } from '#/routes.ts';
import {
  EstablishmentType,
  type EstablishmentChoicesQuery,
  type EstablishmentEditQuery,
  type EstablishmentsAdminQuery,
} from '#/types/graphql.ts';
import { CoordinateInputs } from '#/ui/admin/entity.tsx';
import type { Field } from '#/ui/admin/form.tsx';
import { ListFilter, TitleCell } from '#/ui/admin/list-table.tsx';
import { HeaderAdd } from '#/ui/admin/page.tsx';
import { pinkLink } from '#/ui/admin/public/styles.ts';
import { externalUrl } from '#/ui/public/media.ts';

import {
  createEstablishment,
  deleteEstablishments,
  loadEstablishment,
  loadEstablishmentChoices,
  loadEstablishments,
  updateEstablishment,
} from './data.ts';

const establishments = routes.admin.establishments;

type EstablishmentRow = NonNullable<
  EstablishmentsAdminQuery['establishments']
>['edges'][number]['node'];
type Establishment = NonNullable<EstablishmentEditQuery['establishment']>;

const choices = (connection: EstablishmentChoicesQuery['cuisines']) =>
  (connection?.edges ?? []).map(({ node }) => ({ label: node.name, value: node.id }));

const typeChoices = (t: TFunction) => [
  { label: t('establishments.types.RESTAURANT'), value: EstablishmentType.Restaurant },
  { label: t('establishments.types.BAR'), value: EstablishmentType.Bar },
];

function establishmentFields(
  t: TFunction,
  data: EstablishmentChoicesQuery,
  establishment?: Establishment
): Field[] {
  return [
    {
      label: t('establishments.type'),
      prop: 'type',
      type: 'select',
      required: true,
      choices: typeChoices(t),
    },
    { label: t('establishments.title'), prop: 'title', required: true },
    // The slug comes from the title when the establishment is added
    ...(establishment ? [{ label: t('entity.slug'), prop: 'slug', required: true }] : []),
    { label: t('entity.description'), prop: 'description', type: 'textarea' },
    {
      label: t('establishments.cuisine'),
      prop: 'cuisine',
      type: 'select',
      placeholder: '---',
      choices: choices(data.cuisines),
    },
    {
      label: t('establishments.neighborhood'),
      prop: 'neighborhood',
      type: 'select',
      placeholder: '---',
      choices: choices(data.neighborhoods),
    },
    {
      label: t('venues.streetAddress'),
      prop: 'streetAddress',
      placeholder: t('establishments.addressPlaceholder'),
    },
    { label: t('venues.city'), prop: 'city' },
    { label: t('venues.state'), prop: 'state' },
    { label: t('venues.postalCode'), prop: 'postalCode' },
    {
      label: t('venues.coordinates'),
      prop: 'coordinates',
      type: 'custom',
      group: true,
      // What a save that failed submitted, or what's saved
      render: (values) => {
        const submitted = submittedGroup(values?.coordinates);
        const { latitude, longitude } = establishment?.coordinates ?? {};
        return (
          <>
            <CoordinateInputs coordinates={values ? submitted : establishment?.coordinates} />
            {/* What the boxes started with, so a save can tell whether they were changed */}
            <input
              type="hidden"
              name="coordinates[savedLatitude]"
              value={String((values ? submitted?.savedLatitude : latitude) ?? '')}
            />
            <input
              type="hidden"
              name="coordinates[savedLongitude]"
              value={String((values ? submitted?.savedLongitude : longitude) ?? '')}
            />
          </>
        );
      },
    },
    { label: t('entity.website'), prop: 'website', inputType: 'url' },
  ];
}

export const establishmentsList = adminController(establishments.list, {
  async index(context) {
    const t = getAdminT();
    const { establishments: connection } = await loadEstablishments({
      gql: context.admin.gql,
      searchParams: context.url.searchParams,
    });
    const columns = [
      {
        label: t('establishments.title'),
        render: (establishment: EstablishmentRow) => (
          <TitleCell
            href={establishments.edit.index.href({ id: establishment.id })}
            title={establishment.title}
            id={establishment.id}
          />
        ),
      },
      { label: t('entity.slug'), render: (establishment: EstablishmentRow) => establishment.slug },
      {
        label: t('establishments.type'),
        render: (establishment: EstablishmentRow) =>
          t(`establishments.types.${establishment.type}`),
      },
      {
        label: t('establishments.cuisine'),
        render: (establishment: EstablishmentRow) => establishment.cuisine?.name,
      },
      {
        label: t('establishments.neighborhood'),
        render: (establishment: EstablishmentRow) => establishment.neighborhood?.name,
      },
      {
        label: t('venues.address'),
        render: (establishment: EstablishmentRow) => establishment.address,
      },
      {
        label: t('entity.website'),
        render: (establishment: EstablishmentRow) => {
          const website = externalUrl(establishment.website);
          return (
            website && (
              <a mix={pinkLink} href={website} target="_blank" rel="noreferrer">
                {website}
              </a>
            )
          );
        },
      },
    ];
    return renderListPage(context, 'establishments', {
      links: (
        <>
          <HeaderAdd
            href={establishments.cuisines.list.index.href()}
            label={t('cuisines.heading')}
          />{' '}
          <HeaderAdd
            href={establishments.neighborhoods.list.index.href()}
            label={t('neighborhoods.heading')}
          />
        </>
      ),
      connection,
      columns,
      filters: (
        <ListFilter
          name="type"
          placeholder={t('establishments.allTypes')}
          choices={typeChoices(t)}
        />
      ),
    });
  },

  action: listAction(deleteEstablishments),
});

async function addPage(context: AdminContext, failure?: SaveFailure) {
  const data = await loadEstablishmentChoices({ gql: context.admin.gql });
  return renderAddPage(context, 'establishments', {
    fields: establishmentFields(getAdminT(), data),
    data: { type: EstablishmentType.Restaurant },
    failure,
  });
}

export const establishmentsAdd = adminController(
  establishments.add,
  formActions(addPage, createEstablishment)
);

async function editPage(context: AdminEditContext, failure?: SaveFailure) {
  const data = await loadEstablishment({ gql: context.admin.gql, id: context.params.id });
  const { establishment } = data;
  if (!establishment) {
    return renderAdminNotFound(context);
  }
  return renderEditPage(context, 'establishments', {
    fields: establishmentFields(getAdminT(), data, establishment),
    // A save can fill in the address, even if it found the same street that was cleared.
    formKey: String(establishment.updatedAt),
    data: {
      ...establishment,
      cuisine: establishment.cuisine?.id,
      neighborhood: establishment.neighborhood?.id,
    },
    failure,
  });
}

export const establishmentsEdit = adminController(
  establishments.edit,
  formActions(editPage, updateEstablishment)
);
