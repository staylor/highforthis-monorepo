import { gql } from 'graphql-tag';

import {
  deleteSelected,
  submitForm,
  type FormArgs,
  type GraphQLClient,
} from '#/lib/admin/forms.ts';
import { listVariables, type ListArgs } from '#/lib/admin/list-variables.ts';
import {
  EstablishmentType,
  type EstablishmentChoicesQuery,
  type EstablishmentEditQuery,
  type EstablishmentsAdminQuery,
} from '#/types/graphql.ts';

// Every cuisine and neighborhood to pick from: as many as GraphQL answers at once
const establishmentFormChoicesFragment = gql`
  fragment EstablishmentForm_choices on Query {
    cuisines(first: 1000) {
      edges {
        node {
          id
          name
        }
      }
    }
    neighborhoods(first: 1000) {
      edges {
        node {
          id
          name
        }
      }
    }
  }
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
      postalCode
      slug
      state
      streetAddress
      title
      type
      website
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
  'cuisine',
  'neighborhood',
  'streetAddress',
  'city',
  'state',
  'postalCode',
  'website',
];

export function loadEstablishments({ gql: client, searchParams }: ListArgs) {
  const variables = listVariables(searchParams);
  const type = searchParams.get('type');
  if (type === EstablishmentType.Bar || type === EstablishmentType.Restaurant) {
    variables.type = type;
  }
  return client.query<EstablishmentsAdminQuery>(establishmentsQuery, variables);
}

export function loadEstablishmentChoices({ gql: client }: { gql: GraphQLClient }) {
  return client.query<EstablishmentChoicesQuery>(establishmentChoicesQuery);
}

export function loadEstablishment({ gql: client, id }: { gql: GraphQLClient; id: string }) {
  return client.query<EstablishmentEditQuery>(establishmentQuery, { id });
}

export function createEstablishment(args: FormArgs) {
  return submitForm({
    ...args,
    mutation: createEstablishmentMutation,
    createMutation: 'createEstablishment',
    textFields,
  });
}

export function updateEstablishment({ id, ...args }: FormArgs & { id: string }) {
  return submitForm({
    ...args,
    mutation: updateEstablishmentMutation,
    variables: { id },
    textFields,
  });
}

export function deleteEstablishments(args: FormArgs) {
  return deleteSelected({ ...args, mutation: deleteEstablishmentMutation });
}
