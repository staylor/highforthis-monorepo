import { gql } from 'graphql-tag';

import { featuredMediaFragment } from '#/actions/admin/media/picker-data.ts';
import { submitForm, type FormArgs, type GraphQLClient } from '#/lib/admin/forms.ts';
import type {
  MediaSettingsQuery,
  PodcastSettingsQuery,
  SiteSettingsQuery,
} from '#/types/graphql.ts';

// Each page edits one settings document, saved under a fixed ID.

const siteSettingsQuery = gql`
  query SiteSettings {
    siteSettings {
      id
      copyrightText
      emailAddress
      language
      siteTitle
      siteUrl
      tagline
    }
  }
`;

// GraphQL ignores the settings' id, but the release before it requires one, so web sends it until
// that GraphQL is gone
const updateSiteSettingsMutation = gql`
  mutation UpdateSiteSettings($id: String!, $input: SiteSettingsInput!) {
    updateSiteSettings(id: $id, input: $input) {
      id
    }
  }
`;

const mediaSettingsQuery = gql`
  query MediaSettings {
    mediaSettings {
      id
      crops {
        height
        name
        width
      }
    }
  }
`;

const updateMediaSettingsMutation = gql`
  mutation UpdateMediaSettings($id: String!, $input: MediaSettingsInput!) {
    updateMediaSettings(id: $id, input: $input) {
      id
    }
  }
`;

const podcastSettingsQuery = gql`
  query PodcastSettings {
    podcastSettings {
      id
      category
      copyrightText
      description
      explicit
      feedLink
      generator
      itunesEmail
      itunesName
      language
      managingEditor
      title
      websiteLink
      image {
        ...FeaturedMedia_media
      }
    }
  }
  ${featuredMediaFragment}
`;

const updatePodcastSettingsMutation = gql`
  mutation UpdatePodcastSettings($id: String!, $input: PodcastSettingsInput!) {
    updatePodcastSettings(id: $id, input: $input) {
      id
    }
  }
`;

// Every settings field is text, so none may become a number or a boolean, as a copyright year or
// an "explicit" of "false" would
const siteKeys = ['copyrightText', 'emailAddress', 'language', 'siteTitle', 'siteUrl', 'tagline'];

/** The podcast settings' text fields, in the form's order after the title and description. */
export const podcastTextKeys = [
  'managingEditor',
  'copyrightText',
  'websiteLink',
  'feedLink',
  'itunesName',
  'itunesEmail',
  'generator',
  'language',
  'explicit',
  'category',
];

export function loadSiteSettings({ gql: client }: { gql: GraphQLClient }) {
  return client.query<SiteSettingsQuery>(siteSettingsQuery);
}

export function updateSiteSettings(args: FormArgs) {
  return submitForm({
    ...args,
    mutation: updateSiteSettingsMutation,
    variables: { id: 'site' },
    textFields: siteKeys,
  });
}

export function loadMediaSettings({ gql: client }: { gql: GraphQLClient }) {
  return client.query<MediaSettingsQuery>(mediaSettingsQuery);
}

/** The editable rows, including blank ones, in their submitted order. */
export function cropRows(crops: unknown) {
  if (!Array.isArray(crops)) return [];
  return Object.values(crops).map((row) => ({
    name: typeof row?.name === 'string' ? row.name : '',
    width: typeof row?.width === 'string' ? row.width : '',
    height: typeof row?.height === 'string' ? row.height : '',
  }));
}

export function updateMediaSettings(args: FormArgs) {
  const dimension = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) ? parsed : Number.NaN;
  };
  return submitForm({
    ...args,
    mutation: updateMediaSettingsMutation,
    variables: { id: 'media' },
    // Keep nested fields as typed until the mutation input is built. A crop can be named "300".
    textFields: ['crops'],
    prepare(input) {
      const rows = cropRows(input.crops)
        .filter((row) => row.name.trim())
        .map((row) => ({
          name: row.name.trim(),
          width: dimension(row.width),
          height: dimension(row.height),
        }));
      if (rows.some((row) => Number.isNaN(row.width) || Number.isNaN(row.height))) {
        return 'Crop dimensions must be whole numbers.';
      }
      input.crops = rows;
    },
  });
}

export function loadPodcastSettings({ gql: client }: { gql: GraphQLClient }) {
  return client.query<PodcastSettingsQuery>(podcastSettingsQuery);
}

export function updatePodcastSettings(args: FormArgs) {
  return submitForm({
    ...args,
    mutation: updatePodcastSettingsMutation,
    variables: { id: 'podcast' },
    textFields: ['title', 'description', 'image', ...podcastTextKeys],
  });
}
