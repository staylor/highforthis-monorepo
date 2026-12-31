import { gql } from 'graphql-tag';

import {
  clearFlashParams,
  deleteSelected,
  submitForm,
  type FormArgs,
  type GraphQLClient,
  type RedirectResult,
} from '#/lib/admin/forms.ts';
import { listVariables, type ListArgs } from '#/lib/admin/list-variables.ts';
import { attempt } from '#/lib/graphql.ts';
import type { ImportVideosMutation, VideoEditQuery, VideosAdminQuery } from '#/types/graphql.ts';

const videoFormFragment = gql`
  fragment VideoForm_video on Video {
    id
    dataPlaylistId
    dataType
    slug
    title
    year
    thumbnails {
      height
      url
      width
    }
  }
`;

const videosQuery = gql`
  query VideosAdmin($after: String, $first: Int, $search: String, $year: Int) {
    videos(after: $after, first: $first, search: $search, year: $year) {
      count
      years
      edges {
        node {
          id
          publishedAt
          slug
          title
          year
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

const deleteVideoMutation = gql`
  mutation DeleteVideo($ids: [String!]!) {
    removeVideo(ids: $ids)
  }
`;

const importVideosMutation = gql`
  mutation ImportVideos {
    importVideos {
      added
      complete
      removed
    }
  }
`;

const videoQuery = gql`
  query VideoEdit($id: String) {
    video(id: $id) {
      ...VideoForm_video
    }
  }
  ${videoFormFragment}
`;

const updateVideoMutation = gql`
  mutation UpdateVideo($id: String!, $input: UpdateVideoInput!) {
    updateVideo(id: $id, input: $input) {
      ...VideoForm_video
    }
  }
  ${videoFormFragment}
`;

const textFields = ['title', 'slug', 'dataType'];

export function loadVideos({ gql: client, searchParams }: ListArgs) {
  const variables = listVariables(searchParams);
  const year = Number(searchParams.get('year'));
  if (year) {
    variables.year = year;
  }
  return client.query<VideosAdminQuery>(videosQuery, variables);
}

export function deleteVideos(args: FormArgs) {
  return deleteSelected({ ...args, mutation: deleteVideoMutation });
}

/**
 * Imports the videos from YouTube, then comes back to the list with ?added=<count> and
 * ?removed=<count>, or ?imported=0 when there were none of either, and with ?importFailed=1 when
 * the import didn't read every playlist.
 */
export async function importVideos({
  gql: client,
  url,
}: Pick<FormArgs, 'gql' | 'url'>): Promise<RedirectResult> {
  const { data } = await attempt(client.mutate<ImportVideosMutation>(importVideosMutation));
  const { added, removed, complete } = data?.importVideos ?? {
    added: 0,
    removed: 0,
    complete: false,
  };
  const redirectUrl = new URL(url);
  clearFlashParams(redirectUrl);
  if (added) redirectUrl.searchParams.set('added', String(added));
  if (removed) redirectUrl.searchParams.set('removed', String(removed));
  if (!complete) redirectUrl.searchParams.set('importFailed', '1');
  else if (!added && !removed) redirectUrl.searchParams.set('imported', '0');
  return { redirectTo: redirectUrl.toString() };
}

export function loadVideo({ gql: client, id }: { gql: GraphQLClient; id: string }) {
  return client.query<VideoEditQuery>(videoQuery, { id });
}

export function updateVideo({ id, ...args }: FormArgs & { id: string }) {
  return submitForm({
    ...args,
    mutation: updateVideoMutation,
    variables: { id },
    textFields,
    prepare(input) {
      // dataType is non-nullable in Video, so an emptied field leaves the saved type alone
      if (input.dataType === null) {
        delete input.dataType;
      }
    },
  });
}
