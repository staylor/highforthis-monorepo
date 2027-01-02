import { gql } from 'graphql-tag';

import {
  deleteSelected,
  submitForm,
  type FormArgs,
  type GraphQLClient,
} from '#/lib/admin/forms.ts';
import { listVariables, type ListArgs } from '#/lib/admin/list-variables.ts';
import { withEveryPage } from '#/lib/paging.ts';
import {
  EstablishmentType,
  type EstablishmentChoicesQuery,
  type EstablishmentEditQuery,
  type EstablishmentFormCuisinesQuery,
  type EstablishmentFormNeighborhoodsQuery,
  type EstablishmentsAdminQuery,
} from '#/types/graphql.ts';

const cuisineChoicesFragment = gql`
  fragment EstablishmentForm_cuisines on CuisineConnection {
    edges {
      cursor
      node {
        id
        name
      }
    }
    pageInfo {
      hasNextPage
    }
  }
`;

const neighborhoodChoicesFragment = gql`
  fragment EstablishmentForm_neighborhoods on NeighborhoodConnection {
    edges {
      cursor
      node {
        id
        name
      }
    }
    pageInfo {
      hasNextPage
    }
  }
`;

const establishmentFormChoicesFragment = gql`
  fragment EstablishmentForm_choices on Query {
    cuisines(first: 1000) {
      ...EstablishmentForm_cuisines
    }
    neighborhoods(first: 1000) {
      ...EstablishmentForm_neighborhoods
    }
  }
  ${cuisineChoicesFragment}
  ${neighborhoodChoicesFragment}
`;

const cuisineChoicesQuery = gql`
  query EstablishmentFormCuisines($after: String!) {
    cuisines(after: $after, first: 1000) {
      ...EstablishmentForm_cuisines
    }
  }
  ${cuisineChoicesFragment}
`;

const neighborhoodChoicesQuery = gql`
  query EstablishmentFormNeighborhoods($after: String!) {
    neighborhoods(after: $after, first: 1000) {
      ...EstablishmentForm_neighborhoods
    }
  }
  ${neighborhoodChoicesFragment}
`;

const establishmentsQuery = gql`
  query EstablishmentsAdmin(
    $after: String
    $first: Int
    $search: String
    $type: EstablishmentType
  ) {
    establishments(after: $after, first: $first, search: $search, type: $type) {
      count
      edges {
        node {
          id
          address
          slug
          title
          type
          website
          cuisine {
            id
            name
          }
          neighborhood {
            id
            name
          }
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

const establishmentChoicesQuery = gql`
  query EstablishmentChoices {
    ...EstablishmentForm_choices
  }
  ${establishmentFormChoicesFragment}
`;

const establishmentQuery = gql`
  query EstablishmentEdit($id: String!) {
    ...EstablishmentForm_choices
    establishment(id: $id) {
      id
      city
      description
      postalCode
      slug
      state
      streetAddress
      title
      type
      updatedAt
      website
      coordinates {
        latitude
        longitude
      }
      cuisine {
        id
      }
      neighborhood {
        id
      }
    }
  }
  ${establishmentFormChoicesFragment}
`;

const createEstablishmentMutation = gql`
  mutation CreateEstablishment($input: CreateEstablishmentInput!) {
    createEstablishment(input: $input) {
      id
    }
  }
`;

const updateEstablishmentMutation = gql`
  mutation UpdateEstablishment($id: String!, $input: UpdateEstablishmentInput!) {
    updateEstablishment(id: $id, input: $input) {
      id
    }
  }
`;

const deleteEstablishmentMutation = gql`
  mutation DeleteEstablishment($ids: [String!]!) {
    removeEstablishment(ids: $ids)
  }
`;

// The selects are here too, so choosing the empty one clears what was saved
const textFields = [
  'title',
  'slug',
  'description',
  'cuisine',
  'neighborhood',
  'streetAddress',
  'city',
  'state',
  'postalCode',
  'website',
];

/**
 * Coordinates are sent only when they were changed. The form submits every field, so the ones it
 * was opened with would otherwise stay on an address that has since changed. Emptying either saved
 * coordinate clears both, so the save looks the address up again.
 */
function changedCoordinates(input: Record<string, any>) {
  const { latitude, longitude, savedLatitude, savedLongitude } = input.coordinates ?? {};
  if (latitude === savedLatitude && longitude === savedLongitude) {
    delete input.coordinates;
    return;
  }
  const invalid =
    (latitude !== undefined && typeof latitude !== 'number') ||
    (longitude !== undefined && typeof longitude !== 'number');
  if (invalid) {
    input.coordinates = { latitude, longitude };
    return;
  }
  if (latitude === undefined || longitude === undefined) {
    if (savedLatitude === undefined && savedLongitude === undefined) {
      return 'Enter both latitude and longitude.';
    }
    input.coordinates = { latitude: null, longitude: null };
  } else {
    input.coordinates = { latitude, longitude };
  }
}

export function loadEstablishments({ gql: client, searchParams }: ListArgs) {
  const variables = listVariables(searchParams);
  const type = searchParams.get('type');
  if (type === EstablishmentType.Bar || type === EstablishmentType.Restaurant) {
    variables.type = type;
  }
  return client.query<EstablishmentsAdminQuery>(establishmentsQuery, variables);
}

// Both forms load the first page of each list together. A missing option would clear a saved
// selection the next time the form is submitted.
async function everyChoice(
  client: GraphQLClient,
  { cuisines, neighborhoods }: EstablishmentChoicesQuery
) {
  const [allCuisines, allNeighborhoods] = await Promise.all([
    cuisines &&
      withEveryPage(cuisines, async (after) => {
        const page = await client.query<EstablishmentFormCuisinesQuery>(cuisineChoicesQuery, {
          after,
        });
        return page.cuisines;
      }),
    neighborhoods &&
      withEveryPage(neighborhoods, async (after) => {
        const page = await client.query<EstablishmentFormNeighborhoodsQuery>(
          neighborhoodChoicesQuery,
          { after }
        );
        return page.neighborhoods;
      }),
  ]);
  return { cuisines: allCuisines, neighborhoods: allNeighborhoods };
}

export async function loadEstablishmentChoices({ gql: client }: { gql: GraphQLClient }) {
  const data = await client.query<EstablishmentChoicesQuery>(establishmentChoicesQuery);
  return everyChoice(client, data);
}

export async function loadEstablishment({ gql: client, id }: { gql: GraphQLClient; id: string }) {
  const data = await client.query<EstablishmentEditQuery>(establishmentQuery, { id });
  return data.establishment ? { ...data, ...(await everyChoice(client, data)) } : data;
}

export function createEstablishment(args: FormArgs) {
  return submitForm({
    ...args,
    mutation: createEstablishmentMutation,
    createMutation: 'createEstablishment',
    textFields,
    prepare: changedCoordinates,
  });
}

export function updateEstablishment({ id, ...args }: FormArgs & { id: string }) {
  return submitForm({
    ...args,
    mutation: updateEstablishmentMutation,
    variables: { id },
    textFields,
    prepare: changedCoordinates,
  });
}

export function deleteEstablishments(args: FormArgs) {
  return deleteSelected({ ...args, mutation: deleteEstablishmentMutation });
}
