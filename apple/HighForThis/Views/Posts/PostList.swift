import HighForThisAPI
import SwiftUI

struct PostList: View {
    @State private var feed = Feeds.posts()
    // Like the website, the list shuffles each post's covers once each time it's shown.
    @State private var artworkSeed = UUID().uuidString
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        FeedList(feed: feed, filter: .all, emptyTitle: .noPosts, systemImage: "note.text") { posts in
            PageTitle(.posts)
            RowGrid(minimumWidth: 260) {
                ForEach(posts, id: \.id) { post in
                    RouteLink(.post(slug: post.slug, title: post.title)) { label(of: post) }
                        #if os(macOS)
                    .buttonStyle(CardButtonStyle(padding: 0))
                        #endif
                        .accessibilityIdentifier("post-\(post.slug)")
                }
            }
        }
        .pageTitle(.posts)
    }

    @ViewBuilder private func label(of post: PostsQuery.Data.Posts.Edge.Node) -> some View {
        #if os(macOS)
        PictureCard {
            let artwork = post.artwork(seed: artworkSeed, width: 640, smallWidth: 300)
            if !artwork.isEmpty {
                PostArtworkCollage(images: artwork)
                    .aspectRatio(3 / 2, contentMode: .fit)
            }
        } words: {
            words(of: post)
        }
        #else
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
            words(of: post)
        }
        #endif
    }

    private func words(of post: PostsQuery.Data.Posts.Edge.Node) -> some View {
        RowLabel(eyebrow: post.date.map { Text(Date(apiTimestamp: $0), format: .postedDate) }, title: post.title)
    }
}

#Preview {
    NavigationStack { PostList() }
}
