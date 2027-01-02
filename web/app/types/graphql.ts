import type * as Types from './schema.ts';

export * from './schema.ts';
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
export type AppleMusicArtworkInput = {
  bgColor?: string | null | undefined;
  height?: number | null | undefined;
  textColor1?: string | null | undefined;
  textColor2?: string | null | undefined;
  url?: string | null | undefined;
  width?: number | null | undefined;
};

export type AppleMusicDataInput = {
  artwork?: AppleMusicArtworkInput | null | undefined;
  id?: string | null | undefined;
  url?: string | null | undefined;
};

export type BulkCreateShowInput = {
  artists: Array<string>;
  attended?: boolean | null | undefined;
  schedule: ShowScheduleInput;
  venue: string;
};

export type CreateArtistInput = {
  description?: string | null | undefined;
  excludeFromSearch?: boolean | null | undefined;
  featuredMedia?: Array<string | null | undefined> | null | undefined;
  name: string;
  website?: string | null | undefined;
};

export type CreateCuisineInput = {
  name: string;
};

export type CreateEstablishmentInput = {
  city?: string | null | undefined;
  coordinates?: EstablishmentCoordinatesInput | null | undefined;
  cuisine?: string | null | undefined;
  description?: string | null | undefined;
  neighborhood?: string | null | undefined;
  postalCode?: string | null | undefined;
  state?: string | null | undefined;
  streetAddress?: string | null | undefined;
  title: string;
  type: EstablishmentType;
  website?: string | null | undefined;
};

export type CreateNeighborhoodInput = {
  name: string;
};

export type CreatePodcastInput = {
  audio?: string | null | undefined;
  description?: string | null | undefined;
  image?: string | null | undefined;
  title: string;
};

export type CreatePostInput = {
  artists?: Array<string | null | undefined> | null | undefined;
  date?: number | null | undefined;
  editorState?: EditorStateInput | null | undefined;
  featuredMedia?: Array<string | null | undefined> | null | undefined;
  status?: PostStatus | null | undefined;
  summary?: string | null | undefined;
  title: string;
};

export type CreateShowInput = {
  artists: Array<string>;
  attended?: boolean | null | undefined;
  notes?: string | null | undefined;
  schedule: ShowScheduleInput;
  title?: string | null | undefined;
  url?: string | null | undefined;
  venue: string;
};

export type CreateUserInput = {
  bio?: string | null | undefined;
  email?: string | null | undefined;
  name?: string | null | undefined;
  password?: string | null | undefined;
  roles?: Array<string | null | undefined> | null | undefined;
};

export type CreateVenueInput = {
  capacity?: string | null | undefined;
  city?: string | null | undefined;
  coordinates?: VenueCoordinatesInput | null | undefined;
  description?: string | null | undefined;
  excludeFromSearch?: boolean | null | undefined;
  featuredMedia?: Array<string | null | undefined> | null | undefined;
  listingsUrl?: string | null | undefined;
  name: string;
  permanentlyClosed?: boolean | null | undefined;
  postalCode?: string | null | undefined;
  state?: string | null | undefined;
  streetAddress?: string | null | undefined;
  website?: string | null | undefined;
};

export type EditorNodeInput = {
  albumId?: string | null | undefined;
  artistName?: string | null | undefined;
  checked?: boolean | null | undefined;
  children?: Array<EditorNodeInput | null | undefined> | null | undefined;
  detail?: number | null | undefined;
  direction?: ElementDirection | null | undefined;
  format?: number | null | undefined;
  imageId?: string | null | undefined;
  indent?: number | null | undefined;
  language?: string | null | undefined;
  listType?: ListType | null | undefined;
  mode?: TextModeType | null | undefined;
  name?: string | null | undefined;
  size?: string | null | undefined;
  start?: number | null | undefined;
  style?: string | null | undefined;
  tag?: string | null | undefined;
  text?: string | null | undefined;
  textFormat?: number | null | undefined;
  textStyle?: string | null | undefined;
  type?: string | null | undefined;
  url?: string | null | undefined;
  value?: number | null | undefined;
  version?: number | null | undefined;
  videoId?: string | null | undefined;
};

export type EditorStateInput = {
  root?: RootNodeInput | null | undefined;
};

export const ElementDirection = {
  Ltr: 'ltr',
  Rtl: 'rtl'
} as const;

export type ElementDirection = typeof ElementDirection[keyof typeof ElementDirection];
export type EntityArg = {
  id?: string | null | undefined;
  slug?: string | null | undefined;
};

export type EstablishmentCoordinatesInput = {
  latitude?: number | null | undefined;
  longitude?: number | null | undefined;
};

export const EstablishmentType = {
  Bar: 'BAR',
  Restaurant: 'RESTAURANT'
} as const;

export type EstablishmentType = typeof EstablishmentType[keyof typeof EstablishmentType];
export const HeadingTag = {
  H1: 'h1',
  H2: 'h2',
  H3: 'h3',
  H4: 'h4',
  H5: 'h5',
  H6: 'h6'
} as const;

export type HeadingTag = typeof HeadingTag[keyof typeof HeadingTag];
export type ImportListingInput = {
  artists: Array<string>;
  sourceId: string;
};

export const ListType = {
  Bullet: 'bullet',
  Check: 'check',
  Number: 'number'
} as const;

export type ListType = typeof ListType[keyof typeof ListType];
export type MediaCropSettingInput = {
  height?: number | null | undefined;
  name?: string | null | undefined;
  width?: number | null | undefined;
};

export type MediaSettingsInput = {
  crops?: Array<MediaCropSettingInput | null | undefined> | null | undefined;
};

export type PodcastSettingsInput = {
  category?: string | null | undefined;
  copyrightText?: string | null | undefined;
  description?: string | null | undefined;
  explicit?: string | null | undefined;
  feedLink?: string | null | undefined;
  generator?: string | null | undefined;
  image?: string | null | undefined;
  itunesEmail?: string | null | undefined;
  itunesName?: string | null | undefined;
  language?: string | null | undefined;
  managingEditor?: string | null | undefined;
  title?: string | null | undefined;
  websiteLink?: string | null | undefined;
};

export const PostStatus = {
  Draft: 'DRAFT',
  Publish: 'PUBLISH'
} as const;

export type PostStatus = typeof PostStatus[keyof typeof PostStatus];
export type RootNodeInput = {
  children?: Array<EditorNodeInput | null | undefined> | null | undefined;
  direction?: ElementDirection | null | undefined;
  format?: number | null | undefined;
  indent?: number | null | undefined;
  type?: string | null | undefined;
  version?: number | null | undefined;
};

export const ShowEntityType = {
  Artist: 'ARTIST',
  Venue: 'VENUE'
} as const;

export type ShowEntityType = typeof ShowEntityType[keyof typeof ShowEntityType];
export const ShowOrder = {
  Asc: 'ASC',
  Desc: 'DESC'
} as const;

export type ShowOrder = typeof ShowOrder[keyof typeof ShowOrder];
export type ShowScheduleInput = {
  localDate: string;
  localTime?: string | null | undefined;
  startsAt?: number | null | undefined;
  timeZone?: string | null | undefined;
};

export const SiteMap = {
  Places: 'PLACES',
  PlacesDrinks: 'PLACES_DRINKS',
  PlacesEats: 'PLACES_EATS',
  Shows: 'SHOWS'
} as const;

export type SiteMap = typeof SiteMap[keyof typeof SiteMap];
export type SiteSettingsInput = {
  copyrightText?: string | null | undefined;
  emailAddress?: string | null | undefined;
  language?: string | null | undefined;
  siteTitle?: string | null | undefined;
  siteUrl?: string | null | undefined;
  tagline?: string | null | undefined;
};

export const TextModeType = {
  Normal: 'normal',
  Segmented: 'segmented',
  Token: 'token'
} as const;

export type TextModeType = typeof TextModeType[keyof typeof TextModeType];
export type UpdateArtistInput = {
  appleMusic?: AppleMusicDataInput | null | undefined;
  description?: string | null | undefined;
  excludeFromSearch?: boolean | null | undefined;
  featuredMedia?: Array<string | null | undefined> | null | undefined;
  name?: string | null | undefined;
  slug?: string | null | undefined;
  website?: string | null | undefined;
};

export type UpdateCuisineInput = {
  name?: string | null | undefined;
  slug?: string | null | undefined;
};

export type UpdateEstablishmentInput = {
  city?: string | null | undefined;
  coordinates?: EstablishmentCoordinatesInput | null | undefined;
  cuisine?: string | null | undefined;
  description?: string | null | undefined;
  neighborhood?: string | null | undefined;
  postalCode?: string | null | undefined;
  slug?: string | null | undefined;
  state?: string | null | undefined;
  streetAddress?: string | null | undefined;
  title?: string | null | undefined;
  type?: EstablishmentType | null | undefined;
  website?: string | null | undefined;
};

export type UpdateMediaUploadInput = {
  altText?: string | null | undefined;
  caption?: string | null | undefined;
  description?: string | null | undefined;
  title?: string | null | undefined;
};

export type UpdateNeighborhoodInput = {
  name?: string | null | undefined;
  slug?: string | null | undefined;
};

export type UpdatePodcastInput = {
  audio?: string | null | undefined;
  description?: string | null | undefined;
  image?: string | null | undefined;
  title: string;
};

export type UpdatePostInput = {
  artists?: Array<string | null | undefined> | null | undefined;
  date?: number | null | undefined;
  editorState?: EditorStateInput | null | undefined;
  featuredMedia?: Array<string | null | undefined> | null | undefined;
  status?: PostStatus | null | undefined;
  summary?: string | null | undefined;
  title?: string | null | undefined;
};

export type UpdateShowInput = {
  artists?: Array<string | null | undefined> | null | undefined;
  attended?: boolean | null | undefined;
  notes?: string | null | undefined;
  schedule?: ShowScheduleInput | null | undefined;
  title?: string | null | undefined;
  url?: string | null | undefined;
  venue?: string | null | undefined;
};

export type UpdateUserInput = {
  bio?: string | null | undefined;
  email?: string | null | undefined;
  name?: string | null | undefined;
  password?: string | null | undefined;
  roles?: Array<string | null | undefined> | null | undefined;
};

export type UpdateVenueInput = {
  capacity?: string | null | undefined;
  city?: string | null | undefined;
  coordinates?: VenueCoordinatesInput | null | undefined;
  description?: string | null | undefined;
  excludeFromSearch?: boolean | null | undefined;
  featuredMedia?: Array<string | null | undefined> | null | undefined;
  listingsUrl?: string | null | undefined;
  name?: string | null | undefined;
  permanentlyClosed?: boolean | null | undefined;
  postalCode?: string | null | undefined;
  slug?: string | null | undefined;
  state?: string | null | undefined;
  streetAddress?: string | null | undefined;
  website?: string | null | undefined;
};

export type UpdateVideoInput = {
  dataId?: string | null | undefined;
  dataPlaylistId?: string | null | undefined;
  dataType?: string | null | undefined;
  position?: number | null | undefined;
  publishedAt?: number | null | undefined;
  publishedISO?: string | null | undefined;
  slug?: string | null | undefined;
  title?: string | null | undefined;
  year?: number | null | undefined;
};

export type VenueCoordinatesInput = {
  latitude?: number | null | undefined;
  longitude?: number | null | undefined;
};

export type ArtistForm_ArtistFragment = { id: string, description: string | null, excludeFromSearch: boolean | null, name: string, slug: string, website: string | null, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null, featuredMedia: Array<
    | { id: string, destination: string, fileName: string, type: string }
    | { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> }
  > | null };

export type ArtistsAdminQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  search?: string | null | undefined;
}>;


export type ArtistsAdminQuery = { artists: { count: number, edges: Array<{ node: { id: string, excludeFromSearch: boolean | null, name: string, slug: string, website: string | null, appleMusic: { id: string | null, url: string | null, artwork: { url: string | null } | null } | null } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type UpdateArtistExcludeMutationVariables = Exact<{
  id: string;
  input: Types.UpdateArtistInput;
}>;


export type UpdateArtistExcludeMutation = { updateArtist: { id: string } | null };

export type DeleteArtistMutationVariables = Exact<{
  ids: Array<string> | string;
}>;


export type DeleteArtistMutation = { removeArtist: boolean | null };

export type ArtistForm_ShowsFragment = { edges: Array<{ cursor: string, node: { id: string, schedule: { localDate: string }, venue: { id: string, name: string } } }>, pageInfo: { hasNextPage: boolean | null } };

export type ArtistShowsAdminQueryVariables = Exact<{
  id?: string | null | undefined;
  after?: string | null | undefined;
}>;


export type ArtistShowsAdminQuery = { shows: { edges: Array<{ cursor: string, node: { id: string, schedule: { localDate: string }, venue: { id: string, name: string } } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type ArtistEditQueryVariables = Exact<{
  id?: string | null | undefined;
}>;


export type ArtistEditQuery = { artist: { id: string, description: string | null, excludeFromSearch: boolean | null, name: string, slug: string, website: string | null, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null, featuredMedia: Array<
      | { id: string, destination: string, fileName: string, type: string }
      | { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> }
    > | null } | null, shows: { edges: Array<{ cursor: string, node: { id: string, schedule: { localDate: string }, venue: { id: string, name: string } } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type CreateArtistMutationVariables = Exact<{
  input: Types.CreateArtistInput;
}>;


export type CreateArtistMutation = { createArtist: { id: string, description: string | null, excludeFromSearch: boolean | null, name: string, slug: string, website: string | null, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null, featuredMedia: Array<
      | { id: string, destination: string, fileName: string, type: string }
      | { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> }
    > | null } | null };

export type UpdateArtistMutationVariables = Exact<{
  id: string;
  input: Types.UpdateArtistInput;
}>;


export type UpdateArtistMutation = { updateArtist: { id: string, description: string | null, excludeFromSearch: boolean | null, name: string, slug: string, website: string | null, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null, featuredMedia: Array<
      | { id: string, destination: string, fileName: string, type: string }
      | { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> }
    > | null } | null };

export type EstablishmentForm_CuisinesFragment = { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } };

export type EstablishmentForm_NeighborhoodsFragment = { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } };

export type EstablishmentForm_ChoicesFragment = { cuisines: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null, neighborhoods: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type EstablishmentFormCuisinesQueryVariables = Exact<{
  after: string;
}>;


export type EstablishmentFormCuisinesQuery = { cuisines: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type EstablishmentFormNeighborhoodsQueryVariables = Exact<{
  after: string;
}>;


export type EstablishmentFormNeighborhoodsQuery = { neighborhoods: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type EstablishmentsAdminQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  search?: string | null | undefined;
  type?: Types.EstablishmentType | null | undefined;
}>;


export type EstablishmentsAdminQuery = { establishments: { count: number, edges: Array<{ node: { id: string, address: string | null, slug: string, title: string, type: Types.EstablishmentType, website: string | null, cuisine: { id: string, name: string } | null, neighborhood: { id: string, name: string } | null } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type EstablishmentChoicesQueryVariables = Exact<{ [key: string]: never; }>;


export type EstablishmentChoicesQuery = { cuisines: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null, neighborhoods: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type EstablishmentEditQueryVariables = Exact<{
  id: string;
}>;


export type EstablishmentEditQuery = { establishment: { id: string, city: string | null, description: string | null, postalCode: string | null, slug: string, state: string | null, streetAddress: string | null, title: string, type: Types.EstablishmentType, updatedAt: number, website: string | null, coordinates: { latitude: number | null, longitude: number | null } | null, cuisine: { id: string } | null, neighborhood: { id: string } | null } | null, cuisines: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null, neighborhoods: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type CreateEstablishmentMutationVariables = Exact<{
  input: Types.CreateEstablishmentInput;
}>;


export type CreateEstablishmentMutation = { createEstablishment: { id: string } | null };

export type UpdateEstablishmentMutationVariables = Exact<{
  id: string;
  input: Types.UpdateEstablishmentInput;
}>;


export type UpdateEstablishmentMutation = { updateEstablishment: { id: string } | null };

export type DeleteEstablishmentMutationVariables = Exact<{
  ids: Array<string> | string;
}>;


export type DeleteEstablishmentMutation = { removeEstablishment: boolean | null };

export type CuisinesAdminQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  search?: string | null | undefined;
}>;


export type CuisinesAdminQuery = { cuisines: { count: number, edges: Array<{ node: { id: string, name: string, slug: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type CuisineEditQueryVariables = Exact<{
  id: string;
}>;


export type CuisineEditQuery = { cuisine: { id: string, name: string, slug: string } | null };

export type CreateCuisineMutationVariables = Exact<{
  input: Types.CreateCuisineInput;
}>;


export type CreateCuisineMutation = { createCuisine: { id: string } | null };

export type UpdateCuisineMutationVariables = Exact<{
  id: string;
  input: Types.UpdateCuisineInput;
}>;


export type UpdateCuisineMutation = { updateCuisine: { id: string } | null };

export type DeleteCuisineMutationVariables = Exact<{
  ids: Array<string> | string;
}>;


export type DeleteCuisineMutation = { removeCuisine: boolean | null };

export type NeighborhoodsAdminQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  search?: string | null | undefined;
}>;


export type NeighborhoodsAdminQuery = { neighborhoods: { count: number, edges: Array<{ node: { id: string, name: string, slug: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type NeighborhoodEditQueryVariables = Exact<{
  id: string;
}>;


export type NeighborhoodEditQuery = { neighborhood: { id: string, name: string, slug: string } | null };

export type CreateNeighborhoodMutationVariables = Exact<{
  input: Types.CreateNeighborhoodInput;
}>;


export type CreateNeighborhoodMutation = { createNeighborhood: { id: string } | null };

export type UpdateNeighborhoodMutationVariables = Exact<{
  id: string;
  input: Types.UpdateNeighborhoodInput;
}>;


export type UpdateNeighborhoodMutation = { updateNeighborhood: { id: string } | null };

export type DeleteNeighborhoodMutationVariables = Exact<{
  ids: Array<string> | string;
}>;


export type DeleteNeighborhoodMutation = { removeNeighborhood: boolean | null };

type MediaForm_Media_AudioUpload_Fragment = { description: string | null, duration: number | null, id: string, destination: string, fileName: string, fileSize: number, mimeType: string, originalName: string, title: string | null, type: string, images: Array<{ fileName: string, fileSize: number, height: number, width: number } | null> | null };

type MediaForm_Media_ImageUpload_Fragment = { altText: string | null, caption: string | null, height: number | null, width: number | null, id: string, destination: string, fileName: string, fileSize: number, mimeType: string, originalName: string, title: string | null, type: string, crops: Array<{ fileName: string, fileSize: number, height: number, width: number }> };

type MediaForm_Media_VideoUpload_Fragment = { description: string | null, duration: number | null, height: number | null, width: number | null, id: string, destination: string, fileName: string, fileSize: number, mimeType: string, originalName: string, title: string | null, type: string };

export type MediaForm_MediaFragment =
  | MediaForm_Media_AudioUpload_Fragment
  | MediaForm_Media_ImageUpload_Fragment
  | MediaForm_Media_VideoUpload_Fragment
;

export type UploadsAdminQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  mimeType?: string | null | undefined;
  search?: string | null | undefined;
  type?: string | null | undefined;
}>;


export type UploadsAdminQuery = { uploads: { count: number, mimeTypes: Array<string> | null, types: Array<string> | null, edges: Array<{ node:
        | { id: string, destination: string, mimeType: string, originalName: string, title: string | null, type: string, images: Array<{ fileName: string, width: number } | null> | null }
        | { id: string, destination: string, mimeType: string, originalName: string, title: string | null, type: string, crops: Array<{ fileName: string, width: number }> }
        | { id: string, destination: string, mimeType: string, originalName: string, title: string | null, type: string }
       }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type DeleteMediaMutationVariables = Exact<{
  ids: Array<string> | string;
}>;


export type DeleteMediaMutation = { removeMediaUpload: boolean | null };

export type MediaAdminQueryVariables = Exact<{
  id: string;
}>;


export type MediaAdminQuery = { media:
    | { description: string | null, duration: number | null, id: string, destination: string, fileName: string, fileSize: number, mimeType: string, originalName: string, title: string | null, type: string, images: Array<{ fileName: string, fileSize: number, height: number, width: number } | null> | null }
    | { altText: string | null, caption: string | null, height: number | null, width: number | null, id: string, destination: string, fileName: string, fileSize: number, mimeType: string, originalName: string, title: string | null, type: string, crops: Array<{ fileName: string, fileSize: number, height: number, width: number }> }
    | { description: string | null, duration: number | null, height: number | null, width: number | null, id: string, destination: string, fileName: string, fileSize: number, mimeType: string, originalName: string, title: string | null, type: string }
   | null };

export type UpdateMediaMutationVariables = Exact<{
  id: string;
  input: Types.UpdateMediaUploadInput;
}>;


export type UpdateMediaMutation = { updateMediaUpload:
    | { description: string | null, duration: number | null, id: string, destination: string, fileName: string, fileSize: number, mimeType: string, originalName: string, title: string | null, type: string, images: Array<{ fileName: string, fileSize: number, height: number, width: number } | null> | null }
    | { altText: string | null, caption: string | null, height: number | null, width: number | null, id: string, destination: string, fileName: string, fileSize: number, mimeType: string, originalName: string, title: string | null, type: string, crops: Array<{ fileName: string, fileSize: number, height: number, width: number }> }
    | { description: string | null, duration: number | null, height: number | null, width: number | null, id: string, destination: string, fileName: string, fileSize: number, mimeType: string, originalName: string, title: string | null, type: string }
   | null };

export type AlbumCoversAdminQueryVariables = Exact<{
  term: string;
}>;


export type AlbumCoversAdminQuery = { appleMusicAlbums: { error: string | null, albums: Array<{ id: string, artistName: string, cover: string, name: string, releaseDate: string | null, url: string | null, artwork: { height: number | null, width: number | null } }> } };

export type AddAlbumCoversMutationVariables = Exact<{
  ids: Array<string> | string;
}>;


export type AddAlbumCoversMutation = { addAlbumCovers: Array<{ id: string }> };

type FeaturedMedia_Media_AudioUpload_Fragment = { id: string, destination: string, fileName: string, type: string };

type FeaturedMedia_Media_ImageUpload_Fragment = { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> };

type FeaturedMedia_Media_VideoUpload_Fragment = { id: string, destination: string, fileName: string, type: string };

export type FeaturedMedia_MediaFragment =
  | FeaturedMedia_Media_AudioUpload_Fragment
  | FeaturedMedia_Media_ImageUpload_Fragment
  | FeaturedMedia_Media_VideoUpload_Fragment
;

export type MediaPickerQueryVariables = Exact<{
  cursor?: string | null | undefined;
  first?: number | null | undefined;
  type?: string | null | undefined;
}>;


export type MediaPickerQuery = { uploads: { edges: Array<{ node:
        | { id: string, destination: string, fileName: string, title: string | null, images: Array<{ fileName: string, width: number } | null> | null }
        | { id: string, destination: string, fileName: string, title: string | null, crops: Array<{ fileName: string, width: number }> }
        | { id: string, destination: string, fileName: string, title: string | null }
       }>, pageInfo: { endCursor: string | null, hasNextPage: boolean | null } } | null };

export type VideoPickerQueryVariables = Exact<{
  cursor?: string | null | undefined;
  first?: number | null | undefined;
}>;


export type VideoPickerQuery = { videos: { edges: Array<{ node: { id: string, dataId: string, slug: string, title: string, thumbnails: Array<{ height: number, url: string, width: number }> } }>, pageInfo: { endCursor: string | null, hasNextPage: boolean | null } } | null };

export type PodcastForm_PodcastFragment = { id: string, description: string, title: string, audio: { id: string, destination: string, fileName: string, type: string } | null, image: { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> } | null };

export type PodcastsAdminQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  search?: string | null | undefined;
}>;


export type PodcastsAdminQuery = { podcasts: { count: number, edges: Array<{ node: { id: string, title: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type DeletePodcastMutationVariables = Exact<{
  ids: Array<string> | string;
}>;


export type DeletePodcastMutation = { removePodcast: boolean | null };

export type PodcastEditQueryVariables = Exact<{
  id: string;
}>;


export type PodcastEditQuery = { podcast: { id: string, description: string, title: string, audio: { id: string, destination: string, fileName: string, type: string } | null, image: { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> } | null } | null };

export type CreatePodcastMutationVariables = Exact<{
  input: Types.CreatePodcastInput;
}>;


export type CreatePodcastMutation = { createPodcast: { id: string } | null };

export type UpdatePodcastMutationVariables = Exact<{
  id: string;
  input: Types.UpdatePodcastInput;
}>;


export type UpdatePodcastMutation = { updatePodcast: { id: string, description: string, title: string, audio: { id: string, destination: string, fileName: string, type: string } | null, image: { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> } | null } | null };

export type PostForm_PostFragment = { id: string, date: number | null, slug: string, status: Types.PostStatus | null, summary: string | null, title: string, artists: Array<{ id: string, name: string, slug: string } | null> | null, editorState: { forEditing: string } | null, featuredMedia: Array<
    | { id: string, destination: string, fileName: string, type: string }
    | { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> }
  > | null };

export type PostsAdminQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  search?: string | null | undefined;
}>;


export type PostsAdminQuery = { posts: { count: number, edges: Array<{ node: { id: string, date: number | null, slug: string, status: Types.PostStatus | null, title: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type DeletePostMutationVariables = Exact<{
  ids: Array<string> | string;
}>;


export type DeletePostMutation = { removePost: boolean | null };

export type PostEditQueryVariables = Exact<{
  id: string;
}>;


export type PostEditQuery = { post: { id: string, date: number | null, slug: string, status: Types.PostStatus | null, summary: string | null, title: string, artists: Array<{ id: string, name: string, slug: string } | null> | null, editorState: { forEditing: string } | null, featuredMedia: Array<
      | { id: string, destination: string, fileName: string, type: string }
      | { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> }
    > | null } | null };

export type CreatePostMutationVariables = Exact<{
  input: Types.CreatePostInput;
}>;


export type CreatePostMutation = { createPost: { id: string, date: number | null, slug: string, status: Types.PostStatus | null, summary: string | null, title: string, artists: Array<{ id: string, name: string, slug: string } | null> | null, editorState: { forEditing: string } | null, featuredMedia: Array<
      | { id: string, destination: string, fileName: string, type: string }
      | { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> }
    > | null } | null };

export type UpdatePostMutationVariables = Exact<{
  id: string;
  input: Types.UpdatePostInput;
}>;


export type UpdatePostMutation = { updatePost: { id: string, date: number | null, slug: string, status: Types.PostStatus | null, summary: string | null, title: string, artists: Array<{ id: string, name: string, slug: string } | null> | null, editorState: { forEditing: string } | null, featuredMedia: Array<
      | { id: string, destination: string, fileName: string, type: string }
      | { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> }
    > | null } | null };

export type SiteSettingsQueryVariables = Exact<{ [key: string]: never; }>;


export type SiteSettingsQuery = { siteSettings: { copyrightText: string | null, emailAddress: string | null, language: string | null, siteTitle: string | null, siteUrl: string | null, tagline: string | null } };

export type UpdateSiteSettingsMutationVariables = Exact<{
  input: Types.SiteSettingsInput;
}>;


export type UpdateSiteSettingsMutation = { updateSiteSettings: { __typename: 'SiteSettings' } | null };

export type MediaSettingsQueryVariables = Exact<{ [key: string]: never; }>;


export type MediaSettingsQuery = { mediaSettings: { crops: Array<{ height: number | null, name: string, width: number | null }> } };

export type UpdateMediaSettingsMutationVariables = Exact<{
  input: Types.MediaSettingsInput;
}>;


export type UpdateMediaSettingsMutation = { updateMediaSettings: { __typename: 'MediaSettings' } | null };

export type PodcastSettingsQueryVariables = Exact<{ [key: string]: never; }>;


export type PodcastSettingsQuery = { podcastSettings: { category: string | null, copyrightText: string | null, description: string | null, explicit: string | null, feedLink: string | null, generator: string | null, itunesEmail: string | null, itunesName: string | null, language: string | null, managingEditor: string | null, title: string | null, websiteLink: string | null, image: { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> } | null } };

export type UpdatePodcastSettingsMutationVariables = Exact<{
  input: Types.PodcastSettingsInput;
}>;


export type UpdatePodcastSettingsMutation = { updatePodcastSettings: { __typename: 'PodcastSettings' } | null };

export type ShowForm_ShowFragment = { id: string, attended: boolean | null, notes: string | null, title: string | null, url: string | null, artists: Array<{ id: string, name: string }>, schedule: { localDate: string, localTime: string | null, timeZone: string | null }, venue: { id: string, name: string } };

export type ShowForm_ArtistsFragment = { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } };

export type ShowForm_VenuesFragment = { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } };

export type ShowForm_EntitiesFragment = { artists: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null, venues: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type ShowFormArtistsQueryVariables = Exact<{
  after?: string | null | undefined;
}>;


export type ShowFormArtistsQuery = { artists: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type ShowFormVenuesQueryVariables = Exact<{
  after?: string | null | undefined;
}>;


export type ShowFormVenuesQuery = { venues: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type ShowsAdminQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  order?: Types.ShowOrder | null | undefined;
  search?: string | null | undefined;
}>;


export type ShowsAdminQuery = { shows: { count: number | null, edges: Array<{ node: { id: string, attended: boolean | null, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string }>, schedule: { localDate: string, localTime: string | null }, venue: { id: string, name: string, slug: string } } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type UpdateShowAttendedMutationVariables = Exact<{
  id: string;
  input: Types.UpdateShowInput;
}>;


export type UpdateShowAttendedMutation = { updateShow: { id: string } | null };

export type DeleteShowMutationVariables = Exact<{
  ids: Array<string> | string;
}>;


export type DeleteShowMutation = { removeShow: boolean | null };

export type ShowEntitiesQueryVariables = Exact<{ [key: string]: never; }>;


export type ShowEntitiesQuery = { show: { id: string, attended: boolean | null, notes: string | null, title: string | null, url: string | null, artists: Array<{ id: string, name: string }>, schedule: { localDate: string, localTime: string | null, timeZone: string | null }, venue: { id: string, name: string } } | null, artists: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null, venues: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type CreateShowMutationVariables = Exact<{
  input: Types.CreateShowInput;
}>;


export type CreateShowMutation = { createShow: { id: string } | null };

export type ShowEditQueryVariables = Exact<{
  id: string;
}>;


export type ShowEditQuery = { show: { id: string, attended: boolean | null, notes: string | null, title: string | null, url: string | null, artists: Array<{ id: string, name: string }>, schedule: { localDate: string, localTime: string | null, timeZone: string | null }, venue: { id: string, name: string } } | null, artists: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null, venues: { edges: Array<{ cursor: string, node: { id: string, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type UpdateShowMutationVariables = Exact<{
  id: string;
  input: Types.UpdateShowInput;
}>;


export type UpdateShowMutation = { updateShow: { id: string, attended: boolean | null, notes: string | null, title: string | null, url: string | null, artists: Array<{ id: string, name: string }>, schedule: { localDate: string, localTime: string | null, timeZone: string | null }, venue: { id: string, name: string } } | null };

export type BulkCreateShowsMutationVariables = Exact<{
  input: Array<Types.BulkCreateShowInput> | Types.BulkCreateShowInput;
}>;


export type BulkCreateShowsMutation = { bulkCreateShows: { artistsCreated: number, showsCreated: number, venuesCreated: number } };

export type Listings_VenuesFragment = { edges: Array<{ cursor: string, node: { id: string, listingsUrl: string | null, name: string } }>, pageInfo: { hasNextPage: boolean | null } };

export type ListingsVenuesQueryVariables = Exact<{
  after?: string | null | undefined;
}>;


export type ListingsVenuesQuery = { venues: { edges: Array<{ cursor: string, node: { id: string, listingsUrl: string | null, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type VenueListingsAdminQueryVariables = Exact<{
  venueId: string;
  withListings: boolean;
}>;


export type VenueListingsAdminQuery = { venueListings?: { error: string | null, source: string | null, listings: Array<{ cancelled: boolean, dateChanged: boolean, headliners: Array<string>, localDate: string | null, localTime: string | null, newArtists: Array<string>, sourceId: string, status: string | null, support: Array<string>, url: string | null, show: { id: string } | null }> }, venues: { edges: Array<{ cursor: string, node: { id: string, listingsUrl: string | null, name: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type ImportListingsMutationVariables = Exact<{
  input: Array<Types.ImportListingInput> | Types.ImportListingInput;
  venueId: string;
}>;


export type ImportListingsMutation = { importListings: { artistsCreated: number, showsCreated: number } };

export type UserForm_UserFragment = { id: string, bio: string | null, email: string, name: string | null, roles: Array<string | null> | null };

export type UsersAdminQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  search?: string | null | undefined;
}>;


export type UsersAdminQuery = { users: { count: number, edges: Array<{ node: { id: string, name: string | null } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type DeleteUserMutationVariables = Exact<{
  ids: Array<string> | string;
}>;


export type DeleteUserMutation = { removeUser: boolean | null };

export type UserEditQueryVariables = Exact<{
  id: string;
}>;


export type UserEditQuery = { user: { id: string, bio: string | null, email: string, name: string | null, roles: Array<string | null> | null } | null };

export type CreateUserMutationVariables = Exact<{
  input: Types.CreateUserInput;
}>;


export type CreateUserMutation = { createUser: { id: string } | null };

export type UpdateUserMutationVariables = Exact<{
  id: string;
  input: Types.UpdateUserInput;
}>;


export type UpdateUserMutation = { updateUser: { id: string, bio: string | null, email: string, name: string | null, roles: Array<string | null> | null } | null };

export type VenueForm_VenueFragment = { id: string, capacity: string | null, city: string | null, description: string | null, excludeFromSearch: boolean | null, listingsUrl: string | null, name: string, permanentlyClosed: boolean | null, postalCode: string | null, slug: string, state: string | null, streetAddress: string | null, updatedAt: number, website: string | null, coordinates: { latitude: number | null, longitude: number | null } | null, featuredMedia: Array<
    | { id: string, destination: string, fileName: string, type: string }
    | { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> }
  > | null };

export type VenuesAdminQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  search?: string | null | undefined;
}>;


export type VenuesAdminQuery = { venues: { count: number, edges: Array<{ node: { id: string, address: string | null, capacity: string | null, excludeFromSearch: boolean | null, name: string, permanentlyClosed: boolean | null, slug: string, website: string | null, featuredMedia: Array<
          | { id: string, destination: string, crops: Array<{ fileName: string, width: number }> }
          | Record<PropertyKey, never>
        > | null } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type UpdateVenueFlagMutationVariables = Exact<{
  id: string;
  input: Types.UpdateVenueInput;
}>;


export type UpdateVenueFlagMutation = { updateVenue: { id: string } | null };

export type DeleteVenueMutationVariables = Exact<{
  ids: Array<string> | string;
}>;


export type DeleteVenueMutation = { removeVenue: boolean | null };

export type VenueForm_ShowsFragment = { edges: Array<{ cursor: string, node: { id: string, title: string | null, artists: Array<{ id: string, name: string }>, schedule: { localDate: string } } }>, pageInfo: { hasNextPage: boolean | null } };

export type VenueShowsAdminQueryVariables = Exact<{
  id?: string | null | undefined;
  after?: string | null | undefined;
}>;


export type VenueShowsAdminQuery = { shows: { edges: Array<{ cursor: string, node: { id: string, title: string | null, artists: Array<{ id: string, name: string }>, schedule: { localDate: string } } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type VenueEditQueryVariables = Exact<{
  id?: string | null | undefined;
}>;


export type VenueEditQuery = { shows: { edges: Array<{ cursor: string, node: { id: string, title: string | null, artists: Array<{ id: string, name: string }>, schedule: { localDate: string } } }>, pageInfo: { hasNextPage: boolean | null } } | null, venue: { id: string, capacity: string | null, city: string | null, description: string | null, excludeFromSearch: boolean | null, listingsUrl: string | null, name: string, permanentlyClosed: boolean | null, postalCode: string | null, slug: string, state: string | null, streetAddress: string | null, updatedAt: number, website: string | null, coordinates: { latitude: number | null, longitude: number | null } | null, featuredMedia: Array<
      | { id: string, destination: string, fileName: string, type: string }
      | { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> }
    > | null } | null };

export type CreateVenueMutationVariables = Exact<{
  input: Types.CreateVenueInput;
}>;


export type CreateVenueMutation = { createVenue: { id: string, capacity: string | null, city: string | null, description: string | null, excludeFromSearch: boolean | null, listingsUrl: string | null, name: string, permanentlyClosed: boolean | null, postalCode: string | null, slug: string, state: string | null, streetAddress: string | null, updatedAt: number, website: string | null, coordinates: { latitude: number | null, longitude: number | null } | null, featuredMedia: Array<
      | { id: string, destination: string, fileName: string, type: string }
      | { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> }
    > | null } | null };

export type UpdateVenueMutationVariables = Exact<{
  id: string;
  input: Types.UpdateVenueInput;
}>;


export type UpdateVenueMutation = { updateVenue: { id: string, capacity: string | null, city: string | null, description: string | null, excludeFromSearch: boolean | null, listingsUrl: string | null, name: string, permanentlyClosed: boolean | null, postalCode: string | null, slug: string, state: string | null, streetAddress: string | null, updatedAt: number, website: string | null, coordinates: { latitude: number | null, longitude: number | null } | null, featuredMedia: Array<
      | { id: string, destination: string, fileName: string, type: string }
      | { id: string, destination: string, fileName: string, type: string, crops: Array<{ fileName: string, width: number }> }
    > | null } | null };

export type VideoForm_VideoFragment = { id: string, dataPlaylistId: string, dataType: string, slug: string, title: string, year: number, thumbnails: Array<{ height: number, url: string, width: number }> };

export type VideosAdminQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  search?: string | null | undefined;
  year?: number | null | undefined;
}>;


export type VideosAdminQuery = { videos: { count: number, years: Array<number> | null, edges: Array<{ node: { id: string, publishedAt: number, slug: string, title: string, year: number } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type DeleteVideoMutationVariables = Exact<{
  ids: Array<string> | string;
}>;


export type DeleteVideoMutation = { removeVideo: boolean | null };

export type ImportVideosMutationVariables = Exact<{ [key: string]: never; }>;


export type ImportVideosMutation = { importVideos: { added: number, complete: boolean, removed: number } };

export type VideoEditQueryVariables = Exact<{
  id?: string | null | undefined;
}>;


export type VideoEditQuery = { video: { id: string, dataPlaylistId: string, dataType: string, slug: string, title: string, year: number, thumbnails: Array<{ height: number, url: string, width: number }> } | null };

export type UpdateVideoMutationVariables = Exact<{
  id: string;
  input: Types.UpdateVideoInput;
}>;


export type UpdateVideoMutation = { updateVideo: { id: string, dataPlaylistId: string, dataType: string, slug: string, title: string, year: number, thumbnails: Array<{ height: number, url: string, width: number }> } | null };

export type ArtistQueryVariables = Exact<{
  first?: number | null | undefined;
  slug: string;
}>;


export type ArtistQuery = { artist: { id: string, name: string, slug: string, website: string | null, appleMusic: { id: string | null, url: string | null, artwork: { url: string | null } | null } | null } | null, attended: { count: number | null, edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string }, venue: { id: string, city: string | null, name: string, slug: string, state: string | null } } }>, pageInfo: { hasNextPage: boolean | null } } | null, shows: { edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string, localTime: string | null }, venue: { id: string, name: string, slug: string } } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type VenueQueryVariables = Exact<{
  first?: number | null | undefined;
  slug: string;
}>;


export type VenueQuery = { attended: { count: number | null, edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string }, venue: { id: string, city: string | null, name: string, slug: string, state: string | null } } }>, pageInfo: { hasNextPage: boolean | null } } | null, shows: { edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string, localTime: string | null }, venue: { id: string, name: string, slug: string } } }>, pageInfo: { hasNextPage: boolean | null } } | null, venue: { id: string, address: string | null, capacity: string | null, city: string | null, mapPreviewPath: string | null, name: string, permanentlyClosed: boolean | null, postalCode: string | null, slug: string, state: string | null, streetAddress: string | null, website: string | null, coordinates: { latitude: number | null, longitude: number | null } | null, featuredMedia: Array<
      | { id: string, destination: string, fileName: string }
      | { altText: string | null, id: string, destination: string, fileName: string, crops: Array<{ fileName: string, height: number, width: number }> }
    > | null } | null };

export type HomeQueryVariables = Exact<{
  after?: string | null | undefined;
  before?: string | null | undefined;
  first?: number | null | undefined;
  last?: number | null | undefined;
  year?: number | null | undefined;
}>;


export type HomeQuery = { posts: { edges: Array<{ node: { id: string, slug: string, summary: string | null, title: string, editorState: { root: { children: Array<
              | { album: { id: string, artwork: { url: string | null } } | null }
              | { image: { id: string, destination: string, fileName: string, crops: Array<{ fileName: string, width: number }> } | null }
              | Record<PropertyKey, never>
             | null> | null } | null } | null, featuredMedia: Array<
          | { id: string, destination: string }
          | { fileName: string, id: string, destination: string, crops: Array<{ fileName: string, width: number }> }
        > | null } }> } | null, shows: { edges: Array<{ node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string }, venue: { id: string, name: string } } }> } | null, videos: { count: number, edges: Array<{ cursor: string, node: { id: string, aspectRatio: number | null, dataId: string, posterPath: string | null, slug: string, title: string, thumbnails: Array<{ height: number, url: string, width: number }> } }>, pageInfo: { hasNextPage: boolean | null, hasPreviousPage: boolean | null } } | null };

export type LlmsSummaryQueryVariables = Exact<{ [key: string]: never; }>;


export type LlmsSummaryQuery = { posts: { edges: Array<{ node: { id: string, slug: string, summary: string | null, title: string } }> } | null, shows: { edges: Array<{ node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string }>, schedule: { localDate: string }, venue: { id: string, city: string | null, name: string, state: string | null } } }> } | null };

export type PlacesQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  map: Types.SiteMap;
  type?: Types.EstablishmentType | null | undefined;
}>;


export type PlacesQuery = { establishments: { edges: Array<{ cursor: string, node: { id: string, address: string | null, city: string | null, description: string | null, emoji: string, slug: string, title: string, type: Types.EstablishmentType, website: string | null, coordinates: { latitude: number | null, longitude: number | null } | null, cuisine: { id: string, emoji: string, name: string, slug: string } | null, neighborhood: { id: string, name: string, slug: string } | null } }>, pageInfo: { hasNextPage: boolean | null } } | null, mapPreview: { drawing: string, path: string } | null };

export type PodcastsQueryVariables = Exact<{
  first?: number | null | undefined;
}>;


export type PodcastsQuery = { podcasts: { edges: Array<{ node: { id: string, description: string, title: string } }> } | null };

export type PodcastQueryVariables = Exact<{
  id: string;
}>;


export type PodcastQuery = { podcast: { id: string, date: number | null, description: string, title: string, audio: { id: string, destination: string, duration: number | null, fileName: string } | null } | null };

export type PodcastFeedQueryVariables = Exact<{
  first?: number | null | undefined;
}>;


export type PodcastFeedQuery = { podcasts: { edges: Array<{ node: { id: string, date: number | null, description: string, title: string, audio: { destination: string, duration: number | null, fileName: string, fileSize: number, mimeType: string } | null, image: { destination: string, fileName: string } | null } }> } | null, podcastSettings: { category: string | null, copyrightText: string | null, description: string | null, explicit: string | null, feedLink: string | null, generator: string | null, itunesEmail: string | null, itunesName: string | null, language: string | null, managingEditor: string | null, title: string | null, websiteLink: string | null, image: { destination: string, fileName: string } | null }, siteSettings: { siteUrl: string | null } };

export type PostsQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
}>;


export type PostsQuery = { posts: { edges: Array<{ cursor: string, node: { id: string, slug: string, summary: string | null, title: string, editorState: { root: { children: Array<
              | { album: { id: string, artwork: { url: string | null } } | null }
              | { image: { id: string, destination: string, fileName: string, crops: Array<{ fileName: string, width: number }> } | null }
              | Record<PropertyKey, never>
             | null> | null } | null } | null, featuredMedia: Array<
          | { id: string, destination: string }
          | { fileName: string, id: string, destination: string, crops: Array<{ fileName: string, width: number }> }
        > | null } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type PostQueryVariables = Exact<{
  slug?: string | null | undefined;
}>;


export type PostQuery = { post: { id: string, date: number | null, slug: string, summary: string | null, title: string, updatedAt: number | null, editorState: { root: { children: Array<
          | { albumId: string | null, artistName: string | null, name: string | null, type: string | null, url: string | null, album: { id: string, artistName: string, cover: string, name: string, url: string | null } | null }
          | { type: string | null, children: Array<
              | { type: string | null }
              | { format: number | null, text: string | null, type: string | null }
              | Record<PropertyKey, never>
             | null> | null }
          | { type: string | null, tag: Types.HeadingTag | null, children: Array<
              | { type: string | null }
              | { format: number | null, text: string | null, type: string | null }
              | Record<PropertyKey, never>
             | null> | null }
          | { type: string | null, children: Array<
              | { type: string | null }
              | { format: number | null, text: string | null, type: string | null }
              | Record<PropertyKey, never>
             | null> | null, image: { id: string, altText: string | null, destination: string, fileName: string, height: number | null, width: number | null, crops: Array<{ fileName: string, height: number, width: number }> } | null }
          | { type: string | null, listType: Types.ListType | null, start: number | null, children: Array<
              | { type: string | null }
              | { format: number | null, text: string | null, type: string | null }
              | Record<PropertyKey, never>
             | null> | null, entries: Array<{ format: number | null, listType: Types.ListType | null, parentIndex: number | null, start: number | null, text: string | null, type: string }> }
          | { type: string | null, children: Array<
              | { type: string | null }
              | { format: number | null, text: string | null, type: string | null }
              | Record<PropertyKey, never>
             | null> | null, video: { id: string, aspectRatio: number | null, dataId: string, posterPath: string | null, slug: string, title: string, thumbnails: Array<{ height: number, url: string, width: number }> } | null }
          | Record<PropertyKey, never>
         | null> | null } | null } | null, featuredMedia: Array<
      | { id: string, destination: string }
      | { altText: string | null, fileName: string, height: number | null, width: number | null, id: string, destination: string, crops: Array<{ fileName: string, height: number, width: number }> }
    > | null } | null };

export type AppQueryVariables = Exact<{ [key: string]: never; }>;


export type AppQuery = { podcastSettings: { description: string | null, feedLink: string | null, title: string | null, image: { destination: string, fileName: string } | null }, siteSettings: { copyrightText: string | null, language: string | null, siteTitle: string | null, siteUrl: string | null, tagline: string | null } };

export type SearchQueryVariables = Exact<{
  after?: string | null | undefined;
  artists: number;
  places: number;
  podcasts: number;
  posts: number;
  query: string;
  shows: number;
  venues: number;
  videos: number;
}>;


export type SearchQuery = { search: { fuzzy: boolean, artists: { count: number, edges: Array<{ cursor: string, node: { id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null } }>, pageInfo: { hasNextPage: boolean | null } }, places: { count: number, edges: Array<{ cursor: string, node: { id: string, emoji: string, slug: string, title: string, type: Types.EstablishmentType, cuisine: { id: string, name: string } | null, neighborhood: { id: string, name: string } | null } }>, pageInfo: { hasNextPage: boolean | null } }, podcasts: { count: number, edges: Array<{ cursor: string, node: { id: string, description: string, title: string } }>, pageInfo: { hasNextPage: boolean | null } }, posts: { count: number, edges: Array<{ cursor: string, node: { id: string, slug: string, summary: string | null, title: string } }>, pageInfo: { hasNextPage: boolean | null } }, shows: { count: number | null, edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string }, venue: { id: string, city: string | null, name: string } } }>, pageInfo: { hasNextPage: boolean | null } }, venues: { count: number, edges: Array<{ cursor: string, node: { id: string, city: string | null, name: string, slug: string, state: string | null } }>, pageInfo: { hasNextPage: boolean | null } }, videos: { count: number, edges: Array<{ cursor: string, node: { id: string, posterPath: string | null, slug: string, title: string, thumbnails: Array<{ url: string, width: number }> } }>, pageInfo: { hasNextPage: boolean | null } } } };

export type ShowQueryVariables = Exact<{
  id?: string | null | undefined;
}>;


export type ShowQuery = { show: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, website: string | null, appleMusic: { id: string | null, url: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string, localTime: string | null, startsAt: number | null }, venue: { id: string, city: string | null, name: string, postalCode: string | null, slug: string, state: string | null, streetAddress: string | null, website: string | null, coordinates: { latitude: number | null, longitude: number | null } | null } } | null };

export type ShowsHistoryQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  year?: number | null | undefined;
}>;


export type ShowsHistoryQuery = { shows: { count: number | null, years: Array<number> | null, edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string, localTime: string | null }, venue: { id: string, name: string, slug: string } } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type ShowsHistoryPageQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
  year?: number | null | undefined;
}>;


export type ShowsHistoryPageQuery = { shows: { edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string, localTime: string | null }, venue: { id: string, name: string, slug: string } } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type ShowsQueryVariables = Exact<{
  after?: string | null | undefined;
  artist?: Types.EntityArg | null | undefined;
  first?: number | null | undefined;
  venue?: Types.EntityArg | null | undefined;
}>;


export type ShowsQuery = { shows: { edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string, localTime: string | null }, venue: { id: string, name: string, slug: string } } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type AttendedShowsQueryVariables = Exact<{
  after?: string | null | undefined;
  artist?: Types.EntityArg | null | undefined;
  first?: number | null | undefined;
  venue?: Types.EntityArg | null | undefined;
}>;


export type AttendedShowsQuery = { shows: { count: number | null, edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string }, venue: { id: string, city: string | null, name: string, slug: string, state: string | null } } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type ShowsMapQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
}>;


export type ShowsMapQuery = { mapPreview: { drawing: string, path: string } | null, shows: { edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string }>, schedule: { localDate: string }, venue: { id: string, city: string | null, name: string, slug: string, state: string | null, coordinates: { latitude: number | null, longitude: number | null } | null } } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type ShowStatsQueryVariables = Exact<{
  entity: Types.ShowEntityType;
  leaders: number;
}>;


export type ShowStatsQuery = { leaders: Array<{ count: number, firstLocalDate: string, lastLocalDate: string, entity:
      | { id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { bgColor: string | null, textColor1: string | null, textColor2: string | null, url: string | null } | null } | null }
      | { id: string, city: string | null, name: string, slug: string, state: string | null }
     }>, showStats: Array<{ count: number, entity: { id: string, name: string, slug: string } }>, showTotals: { artists: number, firstLocalDate: string | null, shows: number, venues: number } };

export type SitemapPostsQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
}>;


export type SitemapPostsQuery = { posts: { edges: Array<{ cursor: string, node: { id: string, slug: string, updatedAt: number | null } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type SitemapVideosQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
}>;


export type SitemapVideosQuery = { videos: { years: Array<number> | null, edges: Array<{ cursor: string, node: { id: string, slug: string, updatedAt: number } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type SitemapShowsQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
}>;


export type SitemapShowsQuery = { shows: { edges: Array<{ cursor: string, node: { id: string, artists: Array<{ id: string, slug: string }>, venue: { id: string, slug: string } } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type SitemapAttendedQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
}>;


export type SitemapAttendedQuery = { shows: { edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string }> } }>, pageInfo: { hasNextPage: boolean | null } } | null };

export type SitemapPodcastsQueryVariables = Exact<{
  after?: string | null | undefined;
  first?: number | null | undefined;
}>;


export type SitemapPodcastsQuery = { podcasts: { edges: Array<{ cursor: string, node: { id: string } }>, pageInfo: { hasNextPage: boolean | null } } | null };

type Sitemap_Entity_Artist_Fragment = { id: string, slug: string };

type Sitemap_Entity_Venue_Fragment = { id: string, slug: string };

export type Sitemap_EntityFragment =
  | Sitemap_Entity_Artist_Fragment
  | Sitemap_Entity_Venue_Fragment
;

export type SitemapSeenQueryVariables = Exact<{ [key: string]: never; }>;


export type SitemapSeenQuery = { artists: Array<{ entity: { id: string, slug: string } }>, attended: { years: Array<number> | null } | null, venues: Array<{ entity: { id: string, slug: string } }> };

export type VideosQueryVariables = Exact<{
  after?: string | null | undefined;
  before?: string | null | undefined;
  first?: number | null | undefined;
  last?: number | null | undefined;
  year?: number | null | undefined;
}>;


export type VideosQuery = { videos: { years: Array<number> | null, count: number, edges: Array<{ cursor: string, node: { id: string, aspectRatio: number | null, dataId: string, posterPath: string | null, slug: string, title: string, thumbnails: Array<{ height: number, url: string, width: number }> } }>, pageInfo: { hasNextPage: boolean | null, hasPreviousPage: boolean | null } } | null };

export type VideoQueryVariables = Exact<{
  slug?: string | null | undefined;
}>;


export type VideoQuery = { video: { publishedISO: string, id: string, aspectRatio: number | null, dataId: string, posterPath: string | null, slug: string, title: string, thumbnails: Array<{ height: number, url: string, width: number }> } | null };

export type Billing_ArtistFragment = { id: string, name: string, appleMusic: { id: string | null, url: string | null, artwork: { url: string | null } | null } | null };

export type ArtistLinks_ArtistFragment = { id: string, website: string | null, appleMusic: { id: string | null, url: string | null } | null };

export type PostArtwork_PostFragment = { id: string, editorState: { root: { children: Array<
        | { album: { id: string, artwork: { url: string | null } } | null }
        | { image: { id: string, destination: string, fileName: string, crops: Array<{ fileName: string, width: number }> } | null }
        | Record<PropertyKey, never>
       | null> | null } | null } | null, featuredMedia: Array<
    | { id: string, destination: string }
    | { fileName: string, id: string, destination: string, crops: Array<{ fileName: string, width: number }> }
  > | null };

export type PostContent_EditorStateFragment = { root: { children: Array<
      | { albumId: string | null, artistName: string | null, name: string | null, type: string | null, url: string | null, album: { id: string, artistName: string, cover: string, name: string, url: string | null } | null }
      | { type: string | null, children: Array<
          | { type: string | null }
          | { format: number | null, text: string | null, type: string | null }
          | Record<PropertyKey, never>
         | null> | null }
      | { type: string | null, tag: Types.HeadingTag | null, children: Array<
          | { type: string | null }
          | { format: number | null, text: string | null, type: string | null }
          | Record<PropertyKey, never>
         | null> | null }
      | { type: string | null, children: Array<
          | { type: string | null }
          | { format: number | null, text: string | null, type: string | null }
          | Record<PropertyKey, never>
         | null> | null, image: { id: string, altText: string | null, destination: string, fileName: string, height: number | null, width: number | null, crops: Array<{ fileName: string, height: number, width: number }> } | null }
      | { type: string | null, listType: Types.ListType | null, start: number | null, children: Array<
          | { type: string | null }
          | { format: number | null, text: string | null, type: string | null }
          | Record<PropertyKey, never>
         | null> | null, entries: Array<{ format: number | null, listType: Types.ListType | null, parentIndex: number | null, start: number | null, text: string | null, type: string }> }
      | { type: string | null, children: Array<
          | { type: string | null }
          | { format: number | null, text: string | null, type: string | null }
          | Record<PropertyKey, never>
         | null> | null, video: { id: string, aspectRatio: number | null, dataId: string, posterPath: string | null, slug: string, title: string, thumbnails: Array<{ height: number, url: string, width: number }> } | null }
      | Record<PropertyKey, never>
     | null> | null } | null };

export type RecommendedShows_ShowsFragment = { edges: Array<{ node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string }, venue: { id: string, name: string } } }> };

export type ShowsGrid_ShowsFragment = { edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string, localTime: string | null }, venue: { id: string, name: string, slug: string } } }>, pageInfo: { hasNextPage: boolean | null } };

export type Attended_ShowsFragment = { count: number | null, edges: Array<{ cursor: string, node: { id: string, title: string | null, url: string | null, artists: Array<{ id: string, name: string, slug: string, appleMusic: { id: string | null, artwork: { url: string | null } | null } | null }>, schedule: { localDate: string }, venue: { id: string, city: string | null, name: string, slug: string, state: string | null } } }>, pageInfo: { hasNextPage: boolean | null } };

export type Video_VideoFragment = { id: string, aspectRatio: number | null, dataId: string, posterPath: string | null, slug: string, title: string, thumbnails: Array<{ height: number, url: string, width: number }> };

export type Videos_VideosFragment = { videos: { count: number, edges: Array<{ cursor: string, node: { id: string, aspectRatio: number | null, dataId: string, posterPath: string | null, slug: string, title: string, thumbnails: Array<{ height: number, url: string, width: number }> } }>, pageInfo: { hasNextPage: boolean | null, hasPreviousPage: boolean | null } } | null };
