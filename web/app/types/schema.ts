export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
};

export type AlbumNode = LexicalNode & {
  __typename?: 'AlbumNode';
  album?: Maybe<AppleMusicAlbum>;
  albumId?: Maybe<Scalars['String']['output']>;
  artistName?: Maybe<Scalars['String']['output']>;
  name?: Maybe<Scalars['String']['output']>;
  type?: Maybe<Scalars['String']['output']>;
  url?: Maybe<Scalars['String']['output']>;
};

export type AppleMusicAlbum = {
  __typename?: 'AppleMusicAlbum';
  artistName: Scalars['String']['output'];
  artwork: AppleMusicArtwork;
  cover: Scalars['String']['output'];
  id: Scalars['String']['output'];
  name: Scalars['String']['output'];
  releaseDate?: Maybe<Scalars['String']['output']>;
  url?: Maybe<Scalars['String']['output']>;
};


export type AppleMusicAlbumCoverArgs = {
  size: Scalars['Int']['input'];
};

export type AppleMusicAlbumResults = {
  __typename?: 'AppleMusicAlbumResults';
  albums: Array<AppleMusicAlbum>;
  error?: Maybe<Scalars['String']['output']>;
};

export type AppleMusicArtwork = {
  __typename?: 'AppleMusicArtwork';
  bgColor?: Maybe<Scalars['String']['output']>;
  height?: Maybe<Scalars['Int']['output']>;
  textColor1?: Maybe<Scalars['String']['output']>;
  textColor2?: Maybe<Scalars['String']['output']>;
  url?: Maybe<Scalars['String']['output']>;
  width?: Maybe<Scalars['Int']['output']>;
};

export type AppleMusicArtworkInput = {
  bgColor?: InputMaybe<Scalars['String']['input']>;
  height?: InputMaybe<Scalars['Int']['input']>;
  textColor1?: InputMaybe<Scalars['String']['input']>;
  textColor2?: InputMaybe<Scalars['String']['input']>;
  url?: InputMaybe<Scalars['String']['input']>;
  width?: InputMaybe<Scalars['Int']['input']>;
};

export type AppleMusicData = {
  __typename?: 'AppleMusicData';
  artwork?: Maybe<AppleMusicArtwork>;
  id?: Maybe<Scalars['String']['output']>;
  url?: Maybe<Scalars['String']['output']>;
};

export type AppleMusicDataInput = {
  artwork?: InputMaybe<AppleMusicArtworkInput>;
  id?: InputMaybe<Scalars['String']['input']>;
  url?: InputMaybe<Scalars['String']['input']>;
};

export type Artist = {
  __typename?: 'Artist';
  appleMusic?: Maybe<AppleMusicData>;
  description?: Maybe<Scalars['String']['output']>;
  excludeFromSearch?: Maybe<Scalars['Boolean']['output']>;
  featuredMedia?: Maybe<Array<MediaUpload>>;
  id: Scalars['String']['output'];
  name: Scalars['String']['output'];
  slug: Scalars['String']['output'];
  website?: Maybe<Scalars['String']['output']>;
};

export type ArtistConnection = {
  __typename?: 'ArtistConnection';
  count: Scalars['Int']['output'];
  edges: Array<ArtistEdge>;
  pageInfo: PageInfo;
};

export type ArtistEdge = {
  __typename?: 'ArtistEdge';
  cursor: Scalars['String']['output'];
  node: Artist;
};

export type AudioUpload = MediaUpload & {
  __typename?: 'AudioUpload';
  description?: Maybe<Scalars['String']['output']>;
  destination: Scalars['String']['output'];
  duration?: Maybe<Scalars['Float']['output']>;
  fileName: Scalars['String']['output'];
  fileSize: Scalars['Int']['output'];
  id: Scalars['String']['output'];
  images?: Maybe<Array<Maybe<ImageUploadCrop>>>;
  mimeType: Scalars['String']['output'];
  originalName: Scalars['String']['output'];
  title?: Maybe<Scalars['String']['output']>;
  type: Scalars['String']['output'];
};

export type BulkCreateShowInput = {
  artists: Array<Scalars['String']['input']>;
  attended?: InputMaybe<Scalars['Boolean']['input']>;
  schedule: ShowScheduleInput;
  venue: Scalars['String']['input'];
};

export type BulkCreateShowsResult = {
  __typename?: 'BulkCreateShowsResult';
  artistsCreated: Scalars['Int']['output'];
  showsCreated: Scalars['Int']['output'];
  venuesCreated: Scalars['Int']['output'];
};

export type CodeNode = ElementNodeType & LexicalNode & {
  __typename?: 'CodeNode';
  children?: Maybe<Array<Maybe<EditorNode>>>;
  type?: Maybe<Scalars['String']['output']>;
};

export type CreateArtistInput = {
  description?: InputMaybe<Scalars['String']['input']>;
  excludeFromSearch?: InputMaybe<Scalars['Boolean']['input']>;
  featuredMedia?: InputMaybe<Array<InputMaybe<Scalars['String']['input']>>>;
  name: Scalars['String']['input'];
  website?: InputMaybe<Scalars['String']['input']>;
};

export type CreateCuisineInput = {
  name: Scalars['String']['input'];
};

export type CreateEstablishmentInput = {
  city?: InputMaybe<Scalars['String']['input']>;
  coordinates?: InputMaybe<EstablishmentCoordinatesInput>;
  cuisine?: InputMaybe<Scalars['String']['input']>;
  description?: InputMaybe<Scalars['String']['input']>;
  neighborhood?: InputMaybe<Scalars['String']['input']>;
  postalCode?: InputMaybe<Scalars['String']['input']>;
  state?: InputMaybe<Scalars['String']['input']>;
  streetAddress?: InputMaybe<Scalars['String']['input']>;
  title: Scalars['String']['input'];
  type: EstablishmentType;
  website?: InputMaybe<Scalars['String']['input']>;
};

export type CreateNeighborhoodInput = {
  name: Scalars['String']['input'];
};

export type CreatePodcastInput = {
  audio?: InputMaybe<Scalars['String']['input']>;
  description?: InputMaybe<Scalars['String']['input']>;
  image?: InputMaybe<Scalars['String']['input']>;
  title: Scalars['String']['input'];
};

export type CreatePostInput = {
  artists?: InputMaybe<Array<InputMaybe<Scalars['String']['input']>>>;
  date?: InputMaybe<Scalars['Float']['input']>;
  editorState?: InputMaybe<EditorStateInput>;
  featuredMedia?: InputMaybe<Array<InputMaybe<Scalars['String']['input']>>>;
  status?: InputMaybe<PostStatus>;
  summary?: InputMaybe<Scalars['String']['input']>;
  title: Scalars['String']['input'];
};

export type CreateShowInput = {
  artists: Array<Scalars['String']['input']>;
  attended?: InputMaybe<Scalars['Boolean']['input']>;
  notes?: InputMaybe<Scalars['String']['input']>;
  schedule: ShowScheduleInput;
  title?: InputMaybe<Scalars['String']['input']>;
  url?: InputMaybe<Scalars['String']['input']>;
  venue: Scalars['String']['input'];
};

export type CreateUserInput = {
  bio?: InputMaybe<Scalars['String']['input']>;
  email?: InputMaybe<Scalars['String']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
  password?: InputMaybe<Scalars['String']['input']>;
  roles?: InputMaybe<Array<InputMaybe<Scalars['String']['input']>>>;
};

export type CreateVenueInput = {
  capacity?: InputMaybe<Scalars['String']['input']>;
  city?: InputMaybe<Scalars['String']['input']>;
  coordinates?: InputMaybe<VenueCoordinatesInput>;
  description?: InputMaybe<Scalars['String']['input']>;
  excludeFromSearch?: InputMaybe<Scalars['Boolean']['input']>;
  featuredMedia?: InputMaybe<Array<InputMaybe<Scalars['String']['input']>>>;
  listingsUrl?: InputMaybe<Scalars['String']['input']>;
  name: Scalars['String']['input'];
  permanentlyClosed?: InputMaybe<Scalars['Boolean']['input']>;
  postalCode?: InputMaybe<Scalars['String']['input']>;
  state?: InputMaybe<Scalars['String']['input']>;
  streetAddress?: InputMaybe<Scalars['String']['input']>;
  website?: InputMaybe<Scalars['String']['input']>;
};

export type CreateVideoInput = {
  dataId?: InputMaybe<Scalars['String']['input']>;
  dataPlaylistId?: InputMaybe<Scalars['String']['input']>;
  dataType?: InputMaybe<Scalars['String']['input']>;
  position?: InputMaybe<Scalars['Int']['input']>;
  publishedAt: Scalars['Float']['input'];
  publishedISO?: InputMaybe<Scalars['String']['input']>;
  slug: Scalars['String']['input'];
  title: Scalars['String']['input'];
  year: Scalars['Int']['input'];
};

export type Cuisine = {
  __typename?: 'Cuisine';
  emoji: Scalars['String']['output'];
  id: Scalars['String']['output'];
  name: Scalars['String']['output'];
  slug: Scalars['String']['output'];
};

export type CuisineConnection = {
  __typename?: 'CuisineConnection';
  count: Scalars['Int']['output'];
  edges: Array<CuisineEdge>;
  pageInfo: PageInfo;
};

export type CuisineEdge = {
  __typename?: 'CuisineEdge';
  cursor: Scalars['String']['output'];
  node: Cuisine;
};

export type EditorNode = AlbumNode | CodeNode | ElementNode | HeadingNode | ImageNode | LinebreakNode | ListItemNode | ListNode | QuoteNode | TextNode | VideoNode;

export type EditorNodeInput = {
  albumId?: InputMaybe<Scalars['String']['input']>;
  artistName?: InputMaybe<Scalars['String']['input']>;
  checked?: InputMaybe<Scalars['Boolean']['input']>;
  children?: InputMaybe<Array<InputMaybe<EditorNodeInput>>>;
  detail?: InputMaybe<Scalars['Int']['input']>;
  direction?: InputMaybe<ElementDirection>;
  format?: InputMaybe<Scalars['Int']['input']>;
  imageId?: InputMaybe<Scalars['String']['input']>;
  indent?: InputMaybe<Scalars['Int']['input']>;
  language?: InputMaybe<Scalars['String']['input']>;
  listType?: InputMaybe<ListType>;
  mode?: InputMaybe<TextModeType>;
  name?: InputMaybe<Scalars['String']['input']>;
  size?: InputMaybe<Scalars['String']['input']>;
  start?: InputMaybe<Scalars['Int']['input']>;
  style?: InputMaybe<Scalars['String']['input']>;
  tag?: InputMaybe<Scalars['String']['input']>;
  text?: InputMaybe<Scalars['String']['input']>;
  textFormat?: InputMaybe<Scalars['Int']['input']>;
  textStyle?: InputMaybe<Scalars['String']['input']>;
  type?: InputMaybe<Scalars['String']['input']>;
  url?: InputMaybe<Scalars['String']['input']>;
  value?: InputMaybe<Scalars['Int']['input']>;
  version?: InputMaybe<Scalars['Int']['input']>;
  videoId?: InputMaybe<Scalars['String']['input']>;
};

export type EditorState = {
  __typename?: 'EditorState';
  /** Complete Lexical JSON with media previews for the admin editor. */
  forEditing: Scalars['String']['output'];
  root?: Maybe<ElementNode>;
};

export type EditorStateInput = {
  root?: InputMaybe<RootNodeInput>;
};

export const ElementDirection = {
  Ltr: 'ltr',
  Rtl: 'rtl'
} as const;

export type ElementDirection = typeof ElementDirection[keyof typeof ElementDirection];
export type ElementNode = ElementNodeType & LexicalNode & {
  __typename?: 'ElementNode';
  children?: Maybe<Array<Maybe<EditorNode>>>;
  type?: Maybe<Scalars['String']['output']>;
};

export type ElementNodeType = {
  children?: Maybe<Array<Maybe<EditorNode>>>;
  type?: Maybe<Scalars['String']['output']>;
};

export type EntityArg = {
  id?: InputMaybe<Scalars['String']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
};

export type Establishment = {
  __typename?: 'Establishment';
  address?: Maybe<Scalars['String']['output']>;
  city?: Maybe<Scalars['String']['output']>;
  coordinates?: Maybe<EstablishmentCoordinates>;
  cuisine?: Maybe<Cuisine>;
  description?: Maybe<Scalars['String']['output']>;
  emoji: Scalars['String']['output'];
  id: Scalars['String']['output'];
  neighborhood?: Maybe<Neighborhood>;
  postalCode?: Maybe<Scalars['String']['output']>;
  slug: Scalars['String']['output'];
  state?: Maybe<Scalars['String']['output']>;
  streetAddress?: Maybe<Scalars['String']['output']>;
  title: Scalars['String']['output'];
  type: EstablishmentType;
  updatedAt: Scalars['Float']['output'];
  website?: Maybe<Scalars['String']['output']>;
};

export type EstablishmentConnection = {
  __typename?: 'EstablishmentConnection';
  count: Scalars['Int']['output'];
  edges: Array<EstablishmentEdge>;
  pageInfo: PageInfo;
};

export type EstablishmentCoordinates = {
  __typename?: 'EstablishmentCoordinates';
  latitude?: Maybe<Scalars['Float']['output']>;
  longitude?: Maybe<Scalars['Float']['output']>;
};

export type EstablishmentCoordinatesInput = {
  latitude?: InputMaybe<Scalars['Float']['input']>;
  longitude?: InputMaybe<Scalars['Float']['input']>;
};

export type EstablishmentEdge = {
  __typename?: 'EstablishmentEdge';
  cursor: Scalars['String']['output'];
  node: Establishment;
};

export const EstablishmentType = {
  Bar: 'BAR',
  Restaurant: 'RESTAURANT'
} as const;

export type EstablishmentType = typeof EstablishmentType[keyof typeof EstablishmentType];
export type HeadingNode = ElementNodeType & LexicalNode & {
  __typename?: 'HeadingNode';
  children?: Maybe<Array<Maybe<EditorNode>>>;
  tag?: Maybe<HeadingTag>;
  type?: Maybe<Scalars['String']['output']>;
};

export const HeadingTag = {
  H1: 'h1',
  H2: 'h2',
  H3: 'h3',
  H4: 'h4',
  H5: 'h5',
  H6: 'h6'
} as const;

export type HeadingTag = typeof HeadingTag[keyof typeof HeadingTag];
export type ImageNode = ElementNodeType & LexicalNode & {
  __typename?: 'ImageNode';
  children?: Maybe<Array<Maybe<EditorNode>>>;
  image?: Maybe<ImageUpload>;
  type?: Maybe<Scalars['String']['output']>;
};

export type ImageUpload = MediaUpload & {
  __typename?: 'ImageUpload';
  altText?: Maybe<Scalars['String']['output']>;
  caption?: Maybe<Scalars['String']['output']>;
  crops: Array<ImageUploadCrop>;
  destination: Scalars['String']['output'];
  fileName: Scalars['String']['output'];
  fileSize: Scalars['Int']['output'];
  height?: Maybe<Scalars['Int']['output']>;
  id: Scalars['String']['output'];
  mimeType: Scalars['String']['output'];
  originalName: Scalars['String']['output'];
  title?: Maybe<Scalars['String']['output']>;
  type: Scalars['String']['output'];
  width?: Maybe<Scalars['Int']['output']>;
};

export type ImageUploadCrop = {
  __typename?: 'ImageUploadCrop';
  fileName: Scalars['String']['output'];
  fileSize: Scalars['Int']['output'];
  height: Scalars['Int']['output'];
  width: Scalars['Int']['output'];
};

export type ImportListingInput = {
  artists: Array<Scalars['String']['input']>;
  sourceId: Scalars['String']['input'];
};

export type ImportListingsResult = {
  __typename?: 'ImportListingsResult';
  artistsCreated: Scalars['Int']['output'];
  showsCreated: Scalars['Int']['output'];
};

export type LexicalNode = {
  type?: Maybe<Scalars['String']['output']>;
};

export type LinebreakNode = LexicalNode & {
  __typename?: 'LinebreakNode';
  type?: Maybe<Scalars['String']['output']>;
};

/** A descendant of a list in reading order. A direct child's parentIndex is null. */
export type ListEntry = {
  __typename?: 'ListEntry';
  format?: Maybe<Scalars['Int']['output']>;
  listType?: Maybe<ListType>;
  parentIndex?: Maybe<Scalars['Int']['output']>;
  start?: Maybe<Scalars['Int']['output']>;
  text?: Maybe<Scalars['String']['output']>;
  type: Scalars['String']['output'];
};

export type ListItemNode = ElementNodeType & LexicalNode & {
  __typename?: 'ListItemNode';
  children?: Maybe<Array<Maybe<EditorNode>>>;
  type?: Maybe<Scalars['String']['output']>;
};

export type ListNode = ElementNodeType & LexicalNode & {
  __typename?: 'ListNode';
  children?: Maybe<Array<Maybe<EditorNode>>>;
  /** All list items, nested lists, text runs and line breaks at every depth. */
  entries: Array<ListEntry>;
  listType?: Maybe<ListType>;
  start?: Maybe<Scalars['Int']['output']>;
  type?: Maybe<Scalars['String']['output']>;
};

export const ListType = {
  Bullet: 'bullet',
  Check: 'check',
  Number: 'number'
} as const;

export type ListType = typeof ListType[keyof typeof ListType];
export type Listing = {
  __typename?: 'Listing';
  cancelled: Scalars['Boolean']['output'];
  dateChanged: Scalars['Boolean']['output'];
  headliners: Array<Scalars['String']['output']>;
  localDate?: Maybe<Scalars['String']['output']>;
  localTime?: Maybe<Scalars['String']['output']>;
  newArtists: Array<Scalars['String']['output']>;
  show?: Maybe<Show>;
  sourceId: Scalars['String']['output'];
  status?: Maybe<Scalars['String']['output']>;
  support: Array<Scalars['String']['output']>;
  url?: Maybe<Scalars['String']['output']>;
};

export type MapPreview = {
  __typename?: 'MapPreview';
  drawing: Scalars['String']['output'];
  path: Scalars['String']['output'];
};

export type MediaCropSetting = {
  __typename?: 'MediaCropSetting';
  height?: Maybe<Scalars['Int']['output']>;
  name: Scalars['String']['output'];
  width?: Maybe<Scalars['Int']['output']>;
};

export type MediaCropSettingInput = {
  height?: InputMaybe<Scalars['Int']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
  width?: InputMaybe<Scalars['Int']['input']>;
};

export type MediaSettings = {
  __typename?: 'MediaSettings';
  crops: Array<MediaCropSetting>;
};

export type MediaSettingsInput = {
  crops?: InputMaybe<Array<InputMaybe<MediaCropSettingInput>>>;
};

export type MediaUpload = {
  destination: Scalars['String']['output'];
  fileName: Scalars['String']['output'];
  fileSize: Scalars['Int']['output'];
  id: Scalars['String']['output'];
  mimeType: Scalars['String']['output'];
  originalName: Scalars['String']['output'];
  title?: Maybe<Scalars['String']['output']>;
  type: Scalars['String']['output'];
};

export type MediaUploadConnection = {
  __typename?: 'MediaUploadConnection';
  count: Scalars['Int']['output'];
  edges: Array<MediaUploadEdge>;
  mimeTypes?: Maybe<Array<Scalars['String']['output']>>;
  pageInfo: PageInfo;
  types?: Maybe<Array<Scalars['String']['output']>>;
};

export type MediaUploadEdge = {
  __typename?: 'MediaUploadEdge';
  cursor: Scalars['String']['output'];
  node: MediaUpload;
};

export type Mutation = {
  __typename?: 'Mutation';
  addAlbumCovers: Array<MediaUpload>;
  bulkCreateShows: BulkCreateShowsResult;
  createArtist?: Maybe<Artist>;
  createCuisine?: Maybe<Cuisine>;
  createEstablishment?: Maybe<Establishment>;
  createNeighborhood?: Maybe<Neighborhood>;
  createPodcast?: Maybe<Podcast>;
  createPost?: Maybe<Post>;
  createShow?: Maybe<Show>;
  createUser?: Maybe<User>;
  createVenue?: Maybe<Venue>;
  createVideo?: Maybe<Video>;
  importListings: ImportListingsResult;
  /** Imports the videos from YouTube now, as the schedule does every four hours */
  importVideos: VideoImport;
  removeArtist?: Maybe<Scalars['Boolean']['output']>;
  removeCuisine?: Maybe<Scalars['Boolean']['output']>;
  removeEstablishment?: Maybe<Scalars['Boolean']['output']>;
  removeMediaUpload?: Maybe<Scalars['Boolean']['output']>;
  removeNeighborhood?: Maybe<Scalars['Boolean']['output']>;
  removePodcast?: Maybe<Scalars['Boolean']['output']>;
  removePost?: Maybe<Scalars['Boolean']['output']>;
  removeShow?: Maybe<Scalars['Boolean']['output']>;
  removeUser?: Maybe<Scalars['Boolean']['output']>;
  removeVenue?: Maybe<Scalars['Boolean']['output']>;
  removeVideo?: Maybe<Scalars['Boolean']['output']>;
  updateArtist?: Maybe<Artist>;
  updateCuisine?: Maybe<Cuisine>;
  updateEstablishment?: Maybe<Establishment>;
  updateMediaSettings?: Maybe<MediaSettings>;
  updateMediaUpload?: Maybe<MediaUpload>;
  updateNeighborhood?: Maybe<Neighborhood>;
  updatePodcast?: Maybe<Podcast>;
  updatePodcastSettings?: Maybe<PodcastSettings>;
  updatePost?: Maybe<Post>;
  updateShow?: Maybe<Show>;
  updateSiteSettings?: Maybe<SiteSettings>;
  updateUser?: Maybe<User>;
  updateVenue?: Maybe<Venue>;
  updateVideo?: Maybe<Video>;
};


export type MutationAddAlbumCoversArgs = {
  ids: Array<Scalars['String']['input']>;
};


export type MutationBulkCreateShowsArgs = {
  input: Array<BulkCreateShowInput>;
};


export type MutationCreateArtistArgs = {
  input: CreateArtistInput;
};


export type MutationCreateCuisineArgs = {
  input: CreateCuisineInput;
};


export type MutationCreateEstablishmentArgs = {
  input: CreateEstablishmentInput;
};


export type MutationCreateNeighborhoodArgs = {
  input: CreateNeighborhoodInput;
};


export type MutationCreatePodcastArgs = {
  input: CreatePodcastInput;
};


export type MutationCreatePostArgs = {
  input: CreatePostInput;
};


export type MutationCreateShowArgs = {
  input: CreateShowInput;
};


export type MutationCreateUserArgs = {
  input: CreateUserInput;
};


export type MutationCreateVenueArgs = {
  input: CreateVenueInput;
};


export type MutationCreateVideoArgs = {
  input: CreateVideoInput;
};


export type MutationImportListingsArgs = {
  input: Array<ImportListingInput>;
  venueId: Scalars['String']['input'];
};


export type MutationRemoveArtistArgs = {
  ids: Array<Scalars['String']['input']>;
};


export type MutationRemoveCuisineArgs = {
  ids: Array<Scalars['String']['input']>;
};


export type MutationRemoveEstablishmentArgs = {
  ids: Array<Scalars['String']['input']>;
};


export type MutationRemoveMediaUploadArgs = {
  ids: Array<Scalars['String']['input']>;
};


export type MutationRemoveNeighborhoodArgs = {
  ids: Array<Scalars['String']['input']>;
};


export type MutationRemovePodcastArgs = {
  ids: Array<Scalars['String']['input']>;
};


export type MutationRemovePostArgs = {
  ids: Array<Scalars['String']['input']>;
};


export type MutationRemoveShowArgs = {
  ids: Array<Scalars['String']['input']>;
};


export type MutationRemoveUserArgs = {
  ids: Array<Scalars['String']['input']>;
};


export type MutationRemoveVenueArgs = {
  ids: Array<Scalars['String']['input']>;
};


export type MutationRemoveVideoArgs = {
  ids: Array<Scalars['String']['input']>;
};


export type MutationUpdateArtistArgs = {
  id: Scalars['String']['input'];
  input: UpdateArtistInput;
};


export type MutationUpdateCuisineArgs = {
  id: Scalars['String']['input'];
  input: UpdateCuisineInput;
};


export type MutationUpdateEstablishmentArgs = {
  id: Scalars['String']['input'];
  input: UpdateEstablishmentInput;
};


export type MutationUpdateMediaSettingsArgs = {
  input: MediaSettingsInput;
};


export type MutationUpdateMediaUploadArgs = {
  id: Scalars['String']['input'];
  input: UpdateMediaUploadInput;
};


export type MutationUpdateNeighborhoodArgs = {
  id: Scalars['String']['input'];
  input: UpdateNeighborhoodInput;
};


export type MutationUpdatePodcastArgs = {
  id: Scalars['String']['input'];
  input: UpdatePodcastInput;
};


export type MutationUpdatePodcastSettingsArgs = {
  input: PodcastSettingsInput;
};


export type MutationUpdatePostArgs = {
  id: Scalars['String']['input'];
  input: UpdatePostInput;
};


export type MutationUpdateShowArgs = {
  id: Scalars['String']['input'];
  input: UpdateShowInput;
};


export type MutationUpdateSiteSettingsArgs = {
  input: SiteSettingsInput;
};


export type MutationUpdateUserArgs = {
  id: Scalars['String']['input'];
  input: UpdateUserInput;
};


export type MutationUpdateVenueArgs = {
  id: Scalars['String']['input'];
  input: UpdateVenueInput;
};


export type MutationUpdateVideoArgs = {
  id: Scalars['String']['input'];
  input: UpdateVideoInput;
};

export type Neighborhood = {
  __typename?: 'Neighborhood';
  id: Scalars['String']['output'];
  name: Scalars['String']['output'];
  slug: Scalars['String']['output'];
};

export type NeighborhoodConnection = {
  __typename?: 'NeighborhoodConnection';
  count: Scalars['Int']['output'];
  edges: Array<NeighborhoodEdge>;
  pageInfo: PageInfo;
};

export type NeighborhoodEdge = {
  __typename?: 'NeighborhoodEdge';
  cursor: Scalars['String']['output'];
  node: Neighborhood;
};

export type PageInfo = {
  __typename?: 'PageInfo';
  endCursor?: Maybe<Scalars['String']['output']>;
  hasNextPage?: Maybe<Scalars['Boolean']['output']>;
  hasPreviousPage?: Maybe<Scalars['Boolean']['output']>;
};

export type Podcast = {
  __typename?: 'Podcast';
  audio?: Maybe<AudioUpload>;
  date?: Maybe<Scalars['Float']['output']>;
  description: Scalars['String']['output'];
  id: Scalars['String']['output'];
  image?: Maybe<ImageUpload>;
  title: Scalars['String']['output'];
};

export type PodcastConnection = {
  __typename?: 'PodcastConnection';
  count: Scalars['Int']['output'];
  edges: Array<PodcastEdge>;
  pageInfo: PageInfo;
};

export type PodcastEdge = {
  __typename?: 'PodcastEdge';
  cursor: Scalars['String']['output'];
  node: Podcast;
};

export type PodcastSettings = {
  __typename?: 'PodcastSettings';
  category?: Maybe<Scalars['String']['output']>;
  copyrightText?: Maybe<Scalars['String']['output']>;
  description?: Maybe<Scalars['String']['output']>;
  explicit?: Maybe<Scalars['String']['output']>;
  feedLink?: Maybe<Scalars['String']['output']>;
  generator?: Maybe<Scalars['String']['output']>;
  image?: Maybe<ImageUpload>;
  itunesEmail?: Maybe<Scalars['String']['output']>;
  itunesName?: Maybe<Scalars['String']['output']>;
  language?: Maybe<Scalars['String']['output']>;
  managingEditor?: Maybe<Scalars['String']['output']>;
  title?: Maybe<Scalars['String']['output']>;
  websiteLink?: Maybe<Scalars['String']['output']>;
};

export type PodcastSettingsInput = {
  category?: InputMaybe<Scalars['String']['input']>;
  copyrightText?: InputMaybe<Scalars['String']['input']>;
  description?: InputMaybe<Scalars['String']['input']>;
  explicit?: InputMaybe<Scalars['String']['input']>;
  feedLink?: InputMaybe<Scalars['String']['input']>;
  generator?: InputMaybe<Scalars['String']['input']>;
  image?: InputMaybe<Scalars['String']['input']>;
  itunesEmail?: InputMaybe<Scalars['String']['input']>;
  itunesName?: InputMaybe<Scalars['String']['input']>;
  language?: InputMaybe<Scalars['String']['input']>;
  managingEditor?: InputMaybe<Scalars['String']['input']>;
  title?: InputMaybe<Scalars['String']['input']>;
  websiteLink?: InputMaybe<Scalars['String']['input']>;
};

export type Post = {
  __typename?: 'Post';
  artists?: Maybe<Array<Maybe<Artist>>>;
  date?: Maybe<Scalars['Float']['output']>;
  editorState?: Maybe<EditorState>;
  featuredMedia?: Maybe<Array<MediaUpload>>;
  id: Scalars['String']['output'];
  slug: Scalars['String']['output'];
  status?: Maybe<PostStatus>;
  summary?: Maybe<Scalars['String']['output']>;
  title: Scalars['String']['output'];
  updatedAt?: Maybe<Scalars['Float']['output']>;
};

export type PostConnection = {
  __typename?: 'PostConnection';
  count: Scalars['Int']['output'];
  edges: Array<PostEdge>;
  pageInfo: PageInfo;
};

export type PostEdge = {
  __typename?: 'PostEdge';
  cursor: Scalars['String']['output'];
  node: Post;
};

export const PostStatus = {
  Draft: 'DRAFT',
  Publish: 'PUBLISH'
} as const;

export type PostStatus = typeof PostStatus[keyof typeof PostStatus];
export type Query = {
  __typename?: 'Query';
  appleMusicAlbums: AppleMusicAlbumResults;
  artist?: Maybe<Artist>;
  artists?: Maybe<ArtistConnection>;
  cuisine?: Maybe<Cuisine>;
  cuisines?: Maybe<CuisineConnection>;
  establishment?: Maybe<Establishment>;
  establishments?: Maybe<EstablishmentConnection>;
  mapPreview?: Maybe<MapPreview>;
  media?: Maybe<MediaUpload>;
  mediaSettings: MediaSettings;
  neighborhood?: Maybe<Neighborhood>;
  neighborhoods?: Maybe<NeighborhoodConnection>;
  podcast?: Maybe<Podcast>;
  podcastSettings: PodcastSettings;
  podcasts?: Maybe<PodcastConnection>;
  post?: Maybe<Post>;
  posts?: Maybe<PostConnection>;
  search: SearchResults;
  show?: Maybe<Show>;
  showStats: Array<ShowStat>;
  showTotals: ShowTotals;
  shows?: Maybe<ShowConnection>;
  siteSettings: SiteSettings;
  uploads?: Maybe<MediaUploadConnection>;
  user?: Maybe<User>;
  users?: Maybe<UserConnection>;
  venue?: Maybe<Venue>;
  venueListings: VenueListings;
  venues?: Maybe<VenueConnection>;
  video?: Maybe<Video>;
  videos?: Maybe<VideoConnection>;
};


export type QueryAppleMusicAlbumsArgs = {
  term: Scalars['String']['input'];
};


export type QueryArtistArgs = {
  id?: InputMaybe<Scalars['String']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
};


export type QueryArtistsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  filtered?: InputMaybe<Scalars['Boolean']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
};


export type QueryCuisineArgs = {
  id: Scalars['String']['input'];
};


export type QueryCuisinesArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
};


export type QueryEstablishmentArgs = {
  id: Scalars['String']['input'];
};


export type QueryEstablishmentsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
  type?: InputMaybe<EstablishmentType>;
};


export type QueryMapPreviewArgs = {
  map: SiteMap;
};


export type QueryMediaArgs = {
  id?: InputMaybe<Scalars['String']['input']>;
};


export type QueryNeighborhoodArgs = {
  id: Scalars['String']['input'];
};


export type QueryNeighborhoodsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
};


export type QueryPodcastArgs = {
  id?: InputMaybe<Scalars['String']['input']>;
};


export type QueryPodcastsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
};


export type QueryPostArgs = {
  id?: InputMaybe<Scalars['String']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
};


export type QueryPostsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
  status?: InputMaybe<PostStatus>;
};


export type QuerySearchArgs = {
  includeVideos?: Scalars['Boolean']['input'];
  query: Scalars['String']['input'];
};


export type QueryShowArgs = {
  id?: InputMaybe<Scalars['String']['input']>;
  lastAdded?: InputMaybe<Scalars['Boolean']['input']>;
};


export type QueryShowStatsArgs = {
  entity: ShowEntityType;
  first?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryShowsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  artist?: InputMaybe<EntityArg>;
  attended?: InputMaybe<Scalars['Boolean']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
  latest?: InputMaybe<Scalars['Boolean']['input']>;
  mostRecentYear?: InputMaybe<Scalars['Boolean']['input']>;
  order?: InputMaybe<ShowOrder>;
  search?: InputMaybe<Scalars['String']['input']>;
  venue?: InputMaybe<EntityArg>;
  year?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryUploadsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
  mimeType?: InputMaybe<Scalars['String']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
  type?: InputMaybe<Scalars['String']['input']>;
};


export type QueryUserArgs = {
  id: Scalars['String']['input'];
};


export type QueryUsersArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
};


export type QueryVenueArgs = {
  id?: InputMaybe<Scalars['String']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
};


export type QueryVenueListingsArgs = {
  venueId: Scalars['String']['input'];
};


export type QueryVenuesArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  filtered?: InputMaybe<Scalars['Boolean']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
};


export type QueryVideoArgs = {
  id?: InputMaybe<Scalars['String']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
};


export type QueryVideosArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  before?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
  last?: InputMaybe<Scalars['Int']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
  year?: InputMaybe<Scalars['Int']['input']>;
};

export type QuoteNode = ElementNodeType & LexicalNode & {
  __typename?: 'QuoteNode';
  children?: Maybe<Array<Maybe<EditorNode>>>;
  type?: Maybe<Scalars['String']['output']>;
};

export type RootNodeInput = {
  children?: InputMaybe<Array<InputMaybe<EditorNodeInput>>>;
  direction?: InputMaybe<ElementDirection>;
  format?: InputMaybe<Scalars['Int']['input']>;
  indent?: InputMaybe<Scalars['Int']['input']>;
  type?: InputMaybe<Scalars['String']['input']>;
  version?: InputMaybe<Scalars['Int']['input']>;
};

/** What a search of the site found: each kind of record apart, the best match first. */
export type SearchResults = {
  __typename?: 'SearchResults';
  artists: ArtistConnection;
  establishments: EstablishmentConnection;
  /** Whether nothing had every word that was typed, and these are only spelled like it. */
  fuzzy: Scalars['Boolean']['output'];
  podcasts: PodcastConnection;
  posts: PostConnection;
  shows: ShowConnection;
  venues: VenueConnection;
  videos: VideoConnection;
};


/** What a search of the site found: each kind of record apart, the best match first. */
export type SearchResultsArtistsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
};


/** What a search of the site found: each kind of record apart, the best match first. */
export type SearchResultsEstablishmentsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
};


/** What a search of the site found: each kind of record apart, the best match first. */
export type SearchResultsPodcastsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
};


/** What a search of the site found: each kind of record apart, the best match first. */
export type SearchResultsPostsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
};


/** What a search of the site found: each kind of record apart, the best match first. */
export type SearchResultsShowsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
};


/** What a search of the site found: each kind of record apart, the best match first. */
export type SearchResultsVenuesArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
};


/** What a search of the site found: each kind of record apart, the best match first. */
export type SearchResultsVideosArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
};

export type Show = {
  __typename?: 'Show';
  artists: Array<Artist>;
  attended?: Maybe<Scalars['Boolean']['output']>;
  id: Scalars['String']['output'];
  notes?: Maybe<Scalars['String']['output']>;
  schedule: ShowSchedule;
  title?: Maybe<Scalars['String']['output']>;
  url?: Maybe<Scalars['String']['output']>;
  venue: Venue;
};

export type ShowConnection = {
  __typename?: 'ShowConnection';
  count?: Maybe<Scalars['Int']['output']>;
  edges: Array<ShowEdge>;
  pageInfo: PageInfo;
  years?: Maybe<Array<Scalars['Int']['output']>>;
};

export type ShowEdge = {
  __typename?: 'ShowEdge';
  cursor: Scalars['String']['output'];
  node: Show;
};

export type ShowEntity = Artist | Venue;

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
export type ShowSchedule = {
  __typename?: 'ShowSchedule';
  /** Advertised calendar day at the venue (YYYY-MM-DD). */
  localDate: Scalars['String']['output'];
  /** Venue clock time, through milliseconds when supplied. Null until announced. */
  localTime?: Maybe<Scalars['String']['output']>;
  /** Confirmed start in Unix milliseconds, when known. */
  startsAt?: Maybe<Scalars['Float']['output']>;
  /** IANA zone identifier when known. */
  timeZone?: Maybe<Scalars['String']['output']>;
};

export type ShowScheduleInput = {
  localDate: Scalars['String']['input'];
  localTime?: InputMaybe<Scalars['String']['input']>;
  startsAt?: InputMaybe<Scalars['Float']['input']>;
  timeZone?: InputMaybe<Scalars['String']['input']>;
};

export type ShowStat = {
  __typename?: 'ShowStat';
  count: Scalars['Int']['output'];
  entity: ShowEntity;
  firstLocalDate: Scalars['String']['output'];
  lastLocalDate: Scalars['String']['output'];
};

export type ShowTotals = {
  __typename?: 'ShowTotals';
  artists: Scalars['Int']['output'];
  firstLocalDate?: Maybe<Scalars['String']['output']>;
  shows: Scalars['Int']['output'];
  venues: Scalars['Int']['output'];
};

export const SiteMap = {
  Places: 'PLACES',
  PlacesDrinks: 'PLACES_DRINKS',
  PlacesEats: 'PLACES_EATS',
  Shows: 'SHOWS'
} as const;

export type SiteMap = typeof SiteMap[keyof typeof SiteMap];
export type SiteSettings = {
  __typename?: 'SiteSettings';
  copyrightText?: Maybe<Scalars['String']['output']>;
  emailAddress?: Maybe<Scalars['String']['output']>;
  language?: Maybe<Scalars['String']['output']>;
  siteTitle?: Maybe<Scalars['String']['output']>;
  siteUrl?: Maybe<Scalars['String']['output']>;
  tagline?: Maybe<Scalars['String']['output']>;
};

export type SiteSettingsInput = {
  copyrightText?: InputMaybe<Scalars['String']['input']>;
  emailAddress?: InputMaybe<Scalars['String']['input']>;
  language?: InputMaybe<Scalars['String']['input']>;
  siteTitle?: InputMaybe<Scalars['String']['input']>;
  siteUrl?: InputMaybe<Scalars['String']['input']>;
  tagline?: InputMaybe<Scalars['String']['input']>;
};

export const TextModeType = {
  Normal: 'normal',
  Segmented: 'segmented',
  Token: 'token'
} as const;

export type TextModeType = typeof TextModeType[keyof typeof TextModeType];
export type TextNode = LexicalNode & {
  __typename?: 'TextNode';
  format?: Maybe<Scalars['Int']['output']>;
  text?: Maybe<Scalars['String']['output']>;
  type?: Maybe<Scalars['String']['output']>;
};

export type UpdateArtistInput = {
  appleMusic?: InputMaybe<AppleMusicDataInput>;
  description?: InputMaybe<Scalars['String']['input']>;
  excludeFromSearch?: InputMaybe<Scalars['Boolean']['input']>;
  featuredMedia?: InputMaybe<Array<InputMaybe<Scalars['String']['input']>>>;
  name?: InputMaybe<Scalars['String']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
  website?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateCuisineInput = {
  name?: InputMaybe<Scalars['String']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateEstablishmentInput = {
  city?: InputMaybe<Scalars['String']['input']>;
  coordinates?: InputMaybe<EstablishmentCoordinatesInput>;
  cuisine?: InputMaybe<Scalars['String']['input']>;
  description?: InputMaybe<Scalars['String']['input']>;
  neighborhood?: InputMaybe<Scalars['String']['input']>;
  postalCode?: InputMaybe<Scalars['String']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
  state?: InputMaybe<Scalars['String']['input']>;
  streetAddress?: InputMaybe<Scalars['String']['input']>;
  title?: InputMaybe<Scalars['String']['input']>;
  type?: InputMaybe<EstablishmentType>;
  website?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateMediaUploadInput = {
  altText?: InputMaybe<Scalars['String']['input']>;
  caption?: InputMaybe<Scalars['String']['input']>;
  description?: InputMaybe<Scalars['String']['input']>;
  title?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateNeighborhoodInput = {
  name?: InputMaybe<Scalars['String']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
};

export type UpdatePodcastInput = {
  audio?: InputMaybe<Scalars['String']['input']>;
  description?: InputMaybe<Scalars['String']['input']>;
  image?: InputMaybe<Scalars['String']['input']>;
  title: Scalars['String']['input'];
};

export type UpdatePostInput = {
  artists?: InputMaybe<Array<InputMaybe<Scalars['String']['input']>>>;
  date?: InputMaybe<Scalars['Float']['input']>;
  editorState?: InputMaybe<EditorStateInput>;
  featuredMedia?: InputMaybe<Array<InputMaybe<Scalars['String']['input']>>>;
  status?: InputMaybe<PostStatus>;
  summary?: InputMaybe<Scalars['String']['input']>;
  title?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateShowInput = {
  artists?: InputMaybe<Array<InputMaybe<Scalars['String']['input']>>>;
  attended?: InputMaybe<Scalars['Boolean']['input']>;
  notes?: InputMaybe<Scalars['String']['input']>;
  schedule?: InputMaybe<ShowScheduleInput>;
  title?: InputMaybe<Scalars['String']['input']>;
  url?: InputMaybe<Scalars['String']['input']>;
  venue?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateUserInput = {
  bio?: InputMaybe<Scalars['String']['input']>;
  email?: InputMaybe<Scalars['String']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
  password?: InputMaybe<Scalars['String']['input']>;
  roles?: InputMaybe<Array<InputMaybe<Scalars['String']['input']>>>;
};

export type UpdateVenueInput = {
  capacity?: InputMaybe<Scalars['String']['input']>;
  city?: InputMaybe<Scalars['String']['input']>;
  coordinates?: InputMaybe<VenueCoordinatesInput>;
  description?: InputMaybe<Scalars['String']['input']>;
  excludeFromSearch?: InputMaybe<Scalars['Boolean']['input']>;
  featuredMedia?: InputMaybe<Array<InputMaybe<Scalars['String']['input']>>>;
  listingsUrl?: InputMaybe<Scalars['String']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
  permanentlyClosed?: InputMaybe<Scalars['Boolean']['input']>;
  postalCode?: InputMaybe<Scalars['String']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
  state?: InputMaybe<Scalars['String']['input']>;
  streetAddress?: InputMaybe<Scalars['String']['input']>;
  website?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateVideoInput = {
  dataId?: InputMaybe<Scalars['String']['input']>;
  dataPlaylistId?: InputMaybe<Scalars['String']['input']>;
  dataType?: InputMaybe<Scalars['String']['input']>;
  position?: InputMaybe<Scalars['Int']['input']>;
  publishedAt?: InputMaybe<Scalars['Float']['input']>;
  publishedISO?: InputMaybe<Scalars['String']['input']>;
  slug?: InputMaybe<Scalars['String']['input']>;
  title?: InputMaybe<Scalars['String']['input']>;
  year?: InputMaybe<Scalars['Int']['input']>;
};

export type User = {
  __typename?: 'User';
  bio?: Maybe<Scalars['String']['output']>;
  email: Scalars['String']['output'];
  id: Scalars['String']['output'];
  name?: Maybe<Scalars['String']['output']>;
  roles?: Maybe<Array<Maybe<Scalars['String']['output']>>>;
};

export type UserConnection = {
  __typename?: 'UserConnection';
  count: Scalars['Int']['output'];
  edges: Array<UserEdge>;
  pageInfo: PageInfo;
};

export type UserEdge = {
  __typename?: 'UserEdge';
  cursor: Scalars['String']['output'];
  node: User;
};

export type Venue = {
  __typename?: 'Venue';
  address?: Maybe<Scalars['String']['output']>;
  capacity?: Maybe<Scalars['String']['output']>;
  city?: Maybe<Scalars['String']['output']>;
  coordinates?: Maybe<VenueCoordinates>;
  description?: Maybe<Scalars['String']['output']>;
  excludeFromSearch?: Maybe<Scalars['Boolean']['output']>;
  featuredMedia?: Maybe<Array<MediaUpload>>;
  id: Scalars['String']['output'];
  listingsUrl?: Maybe<Scalars['String']['output']>;
  mapPreviewPath?: Maybe<Scalars['String']['output']>;
  name: Scalars['String']['output'];
  permanentlyClosed?: Maybe<Scalars['Boolean']['output']>;
  postalCode?: Maybe<Scalars['String']['output']>;
  slug: Scalars['String']['output'];
  state?: Maybe<Scalars['String']['output']>;
  streetAddress?: Maybe<Scalars['String']['output']>;
  updatedAt: Scalars['Float']['output'];
  website?: Maybe<Scalars['String']['output']>;
};

export type VenueConnection = {
  __typename?: 'VenueConnection';
  count: Scalars['Int']['output'];
  edges: Array<VenueEdge>;
  pageInfo: PageInfo;
};

export type VenueCoordinates = {
  __typename?: 'VenueCoordinates';
  latitude?: Maybe<Scalars['Float']['output']>;
  longitude?: Maybe<Scalars['Float']['output']>;
};

export type VenueCoordinatesInput = {
  latitude?: InputMaybe<Scalars['Float']['input']>;
  longitude?: InputMaybe<Scalars['Float']['input']>;
};

export type VenueEdge = {
  __typename?: 'VenueEdge';
  cursor: Scalars['String']['output'];
  node: Venue;
};

export type VenueListings = {
  __typename?: 'VenueListings';
  error?: Maybe<Scalars['String']['output']>;
  listings: Array<Listing>;
  source?: Maybe<Scalars['String']['output']>;
};

export type Video = {
  __typename?: 'Video';
  /** Width over height: 0.5625 for a video shot upright. Null until YouTube has said. */
  aspectRatio?: Maybe<Scalars['Float']['output']>;
  dataId: Scalars['String']['output'];
  dataPlaylistId: Scalars['String']['output'];
  dataType: Scalars['String']['output'];
  id: Scalars['String']['output'];
  /** The uploads bucket's folder of its poster in WebP, by width. Null until it's saved. */
  posterPath?: Maybe<Scalars['String']['output']>;
  publishedAt: Scalars['Float']['output'];
  publishedISO: Scalars['String']['output'];
  slug: Scalars['String']['output'];
  thumbnails: Array<VideoThumbnail>;
  title: Scalars['String']['output'];
  updatedAt: Scalars['Float']['output'];
  year: Scalars['Int']['output'];
};

export type VideoConnection = {
  __typename?: 'VideoConnection';
  count: Scalars['Int']['output'];
  edges: Array<VideoEdge>;
  pageInfo: PageInfo;
  years?: Maybe<Array<Scalars['Int']['output']>>;
};

export type VideoEdge = {
  __typename?: 'VideoEdge';
  cursor: Scalars['String']['output'];
  node: Video;
};

/** What an import from YouTube did */
export type VideoImport = {
  __typename?: 'VideoImport';
  added: Scalars['Int']['output'];
  /**
   * Whether it finished: every playlist was read, and the server wasn't stopping. Nothing is removed
   * unless every playlist was read.
   */
  complete: Scalars['Boolean']['output'];
  removed: Scalars['Int']['output'];
};

export type VideoNode = ElementNodeType & LexicalNode & {
  __typename?: 'VideoNode';
  children?: Maybe<Array<Maybe<EditorNode>>>;
  type?: Maybe<Scalars['String']['output']>;
  video?: Maybe<Video>;
};

export type VideoThumbnail = {
  __typename?: 'VideoThumbnail';
  height: Scalars['Int']['output'];
  url: Scalars['String']['output'];
  width: Scalars['Int']['output'];
};

export type VideoUpload = MediaUpload & {
  __typename?: 'VideoUpload';
  description?: Maybe<Scalars['String']['output']>;
  destination: Scalars['String']['output'];
  duration?: Maybe<Scalars['Float']['output']>;
  fileName: Scalars['String']['output'];
  fileSize: Scalars['Int']['output'];
  height?: Maybe<Scalars['Int']['output']>;
  id: Scalars['String']['output'];
  mimeType: Scalars['String']['output'];
  originalName: Scalars['String']['output'];
  title?: Maybe<Scalars['String']['output']>;
  type: Scalars['String']['output'];
  width?: Maybe<Scalars['Int']['output']>;
};
