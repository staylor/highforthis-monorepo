import HighForThisAPI
import SwiftUI

struct PostList: View {
    @State private var feed = Feeds.posts()
    // Like the website, the list shuffles each post's covers once each time it's shown.
    @State private var artworkSeed = UUID().uuidString
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        FeedList(feed: feed, filter: .all, emptyTitle: .noPosts, systemImage: "note.text") { posts in
            ForEach(posts, id: \.id) { post in
                RouteLink(.post(slug: post.slug, title: post.title)) {
                    PictureRow(pictureWidth: 100, regularPictureWidth: 140) {
                        // At accessibility sizes the collage fills the row, so its small tiles are big too.
                        let artwork =
                            dynamicTypeSize.isAccessibilitySize
                            ? post.artwork(seed: artworkSeed, width: 640)
                            : post.artwork(seed: artworkSeed, width: 300, smallWidth: Int(CGFloat.readable(150)))
                        if !artwork.isEmpty {
                            PostArtworkCollage(images: artwork)
                                .aspectRatio(4 / 3, contentMode: .fit)
                        }
                    } words: {
                        RowLabel(eyebrow: post.date.map { Text(Date(apiTimestamp: $0), format: .postedDate) }, title: post.title)
                    }
                }
                .accessibilityIdentifier("post-\(post.slug)")
            }
        }
        .navigationTitle(inAppLanguage: .posts)
    }
}

#Preview {
    NavigationStack { PostList() }
}
