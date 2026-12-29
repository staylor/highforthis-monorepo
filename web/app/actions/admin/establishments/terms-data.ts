import { gql } from 'graphql-tag';

import {
  deleteSelected,
  submitForm,
  type FormArgs,
  type GraphQLClient,
  type RedirectResult,
  type SaveFailure,
} from '#/lib/admin/forms.ts';
import { listVariables, type ListArgs } from '#/lib/admin/list-variables.ts';
import type {
  CuisineEditQuery,
  CuisinesAdminQuery,
  NeighborhoodEditQuery,
  NeighborhoodsAdminQuery,
} from '#/types/graphql.ts';

/** A cuisine or a neighborhood, in its list */
export type TermRow = NonNullable<
  CuisinesAdminQuery['cuisines'] | NeighborhoodsAdminQuery['neighborhoods']
>['edges'][number]['node'];

/** How the cuisines' or the neighborhoods' pages load and save them */
export interface TermData {
  list(
    args: ListArgs
  ): Promise<CuisinesAdminQuery['cuisines'] | NeighborhoodsAdminQuery['neighborhoods']>;
  find(args: {
    gql: GraphQLClient;
    id: string;
  }): Promise<CuisineEditQuery['cuisine'] | NeighborhoodEditQuery['neighborhood']>;
  create(args: FormArgs): Promise<RedirectResult | SaveFailure>;
  update(args: FormArgs & { id: string }): Promise<RedirectResult | SaveFailure>;
  remove(args: FormArgs): Promise<RedirectResult>;
}

const textFields = ['name', 'slug'];

const cuisinesQuery = gql`
  query CuisinesAdmin($after: String, $first: Int, $search: String) {
    cuisines(after: $after, first: $first, search: $search) {
      count
      edges {
        node {
          id
          name
          slug
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

const cuisineQuery = gql`
  query CuisineEdit($id: String!) {
    cuisine(id: $id) {
      id
      name
      slug
    }
  }
`;

const createCuisineMutation = gql`
  mutation CreateCuisine($input: CreateCuisineInput!) {
    createCuisine(input: $input) {
      id
    }
  }
`;

const updateCuisineMutation = gql`
  mutation UpdateCuisine($id: String!, $input: UpdateCuisineInput!) {
    updateCuisine(id: $id, input: $input) {
      id
    }
  }
`;

const deleteCuisineMutation = gql`
  mutation DeleteCuisine($ids: [String!]!) {
    removeCuisine(ids: $ids)
  }
`;

const neighborhoodsQuery = gql`
  query NeighborhoodsAdmin($after: String, $first: Int, $search: String) {
    neighborhoods(after: $after, first: $first, search: $search) {
      count
      edges {
        node {
          id
          name
          slug
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

const neighborhoodQuery = gql`
  query NeighborhoodEdit($id: String!) {
    neighborhood(id: $id) {
      id
      name
      slug
    }
  }
`;

const createNeighborhoodMutation = gql`
  mutation CreateNeighborhood($input: CreateNeighborhoodInput!) {
    createNeighborhood(input: $input) {
      id
    }
  }
`;

const updateNeighborhoodMutation = gql`
  mutation UpdateNeighborhood($id: String!, $input: UpdateNeighborhoodInput!) {
    updateNeighborhood(id: $id, input: $input) {
      id
    }
  }
`;

const deleteNeighborhoodMutation = gql`
  mutation DeleteNeighborhood($ids: [String!]!) {
    removeNeighborhood(ids: $ids)
  }
`;

export const cuisineData: TermData = {
  list: async ({ gql: client, searchParams }) =>
    (await client.query<CuisinesAdminQuery>(cuisinesQuery, listVariables(searchParams))).cuisines,
  find: async ({ gql: client, id }) =>
    (await client.query<CuisineEditQuery>(cuisineQuery, { id })).cuisine,
  create: (args) =>
    submitForm({
      ...args,
      mutation: createCuisineMutation,
      createMutation: 'createCuisine',
      textFields,
    }),
  update: ({ id, ...args }) =>
    submitForm({ ...args, mutation: updateCuisineMutation, variables: { id }, textFields }),
  remove: (args) => deleteSelected({ ...args, mutation: deleteCuisineMutation }),
};

export const neighborhoodData: TermData = {
  list: async ({ gql: client, searchParams }) =>
    (await client.query<NeighborhoodsAdminQuery>(neighborhoodsQuery, listVariables(searchParams)))
      .neighborhoods,
  find: async ({ gql: client, id }) =>
    (await client.query<NeighborhoodEditQuery>(neighborhoodQuery, { id })).neighborhood,
  create: (args) =>
    submitForm({
      ...args,
      mutation: createNeighborhoodMutation,
      createMutation: 'createNeighborhood',
      textFields,
    }),
  update: ({ id, ...args }) =>
    submitForm({ ...args, mutation: updateNeighborhoodMutation, variables: { id }, textFields }),
  remove: (args) => deleteSelected({ ...args, mutation: deleteNeighborhoodMutation }),
};
