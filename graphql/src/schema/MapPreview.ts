const MapPreview = `#graphql
  enum SiteMap {
    SHOWS
    PLACES
    PLACES_EATS
    PLACES_DRINKS
  }

  type MapPreview {
    drawing: String!
    path: String!
  }

  extend type Query {
    mapPreview(map: SiteMap!): MapPreview
  }
`;

export default MapPreview;
