import ApolloTestSupport
import Foundation
import HighForThisAPI
import HighForThisAPITestMocks
import Testing

@testable import HighForThis

struct PostArtworkTests {
    private nonisolated static func image(_ id: String, widths: [Int] = [150, 300, 640]) -> Mock<ImageUpload> {
        Mock<ImageUpload>(
            crops: widths.map { Mock<ImageUploadCrop>(fileName: "\(id)-\($0).jpg", width: $0) }, destination: "2023/12",
            fileName: "\(id).jpg", id: id)
    }

    /// An album block that Apple Music has artwork of this size for
    private nonisolated static func album(_ id: String, width: Int? = 3000, height: Int? = 3000) -> Mock<AlbumNode> {
        let artwork = Mock<AppleMusicArtwork>(height: height, url: "https://art.example/\(id)/{w}x{h}.jpg", width: width)
        return Mock<AlbumNode>(album: Mock<AppleMusicAlbum>(artwork: artwork, id: id), albumId: id)
    }

    private nonisolated static func post(
        covers: [String] = [], coverWidths: [Int] = [150, 300, 640], albums: sending [Mock<AlbumNode>] = [], featured: [String] = [],
        featuredWidths: [Int] = [150, 300, 640]
    ) async -> PostsQuery.Data.Posts.Edge.Node {
        let imageNodes = covers.map { Mock<ImageNode>(image: image($0, widths: coverWidths)) }
        let children: [(any AnyMock)?] = [Mock<HeadingNode>()] + albums + imageNodes + [nil]
        return await PostsQuery.Data.Posts.Edge.Node.from(
            Mock<Post>(
                editorState: Mock<EditorState>(root: Mock<ElementNode>(children: children)),
                featuredMedia: featured.map { image($0, widths: featuredWidths) }, id: "post")
        )
    }

    @Test func albumCoversReplaceTheFeaturedImage() async {
        let post = await Self.post(covers: ["cover-a", "cover-b"], featured: ["featured"])

        let artwork = post.artwork(seed: "seed", width: 300)

        #expect(Set(artwork.map(\.id)) == ["cover-a", "cover-b"])
        #expect(artwork.contains { $0.url.absoluteString == "https://storage.googleapis.com/wonderboymusic/2023/12/cover-a-300.jpg" })
    }

    @Test func aCoverInThePostTwiceShowsOnce() async {
        let post = await Self.post(covers: ["cover-a", "cover-b", "cover-a"])

        #expect(post.artwork(seed: "seed", width: 300).map(\.id).sorted() == ["cover-a", "cover-b"])
    }

    @Test func appleMusicCoversAreNoLargerThanTheRowNeeds() async {
        let post = await Self.post(albums: [
            Self.album("square"), Self.album("wide", width: 3000, height: 1500), Self.album("small", width: 200, height: 200),
        ])

        let artwork = post.artwork(seed: "seed", width: 300)

        #expect(
            Dictionary(uniqueKeysWithValues: artwork.map { ($0.id, $0.url.absoluteString) }) == [
                "album-square": "https://art.example/square/300x300.jpg",
                "album-wide": "https://art.example/wide/300x150.jpg",
                "album-small": "https://art.example/small/200x200.jpg",
            ])
    }

    @Test func anAlbumInThePostTwiceShowsOnce() async {
        let post = await Self.post(albums: [Self.album("a"), Self.album("b"), Self.album("a")])

        #expect(post.artwork(seed: "seed", width: 300).map(\.id).sorted() == ["album-a", "album-b"])
    }

    @Test func albumsAndImagesShareARowInPlaceOfTheFeaturedImage() async {
        let post = await Self.post(covers: ["cover-a"], albums: [Self.album("a")], featured: ["featured"])

        #expect(Set(post.artwork(seed: "seed", width: 300).map(\.id)) == ["album-a", "cover-a"])
    }

    @Test func albumsWithoutArtworkAreLeftOut() async {
        // One Apple Music has no answer for, and one whose artwork has no size
        let albums = [Mock<AlbumNode>(albumId: "gone"), Self.album("bare", width: nil, height: nil)]
        let post = await Self.post(albums: albums, featured: ["featured"])

        #expect(post.artwork(seed: "seed", width: 300).map(\.id) == ["featured"])
    }

    @Test func aRowShowsFiveCovers() async {
        let post = await Self.post(covers: (1...7).map { "cover-\($0)" })

        let artwork = post.artwork(seed: "seed", width: 300)

        #expect(artwork.count == 5)
        #expect(Set(artwork.map(\.id)).count == 5)
    }

    @Test func postsWithoutCoversShowTheirFeaturedImage() async {
        let post = await Self.post(covers: [], featured: ["featured"])

        #expect(
            post.artwork(seed: "seed", width: 300).map(\.url.absoluteString) == [
                "https://storage.googleapis.com/wonderboymusic/2023/12/featured-300.jpg"
            ])
    }

    @Test func imagesWithoutCropsShowAsUploaded() async {
        // A picture in the post is one of its covers without crops too, so the featured image doesn't show
        let withoutCrops = await Self.post(covers: ["cover-a"], coverWidths: [], featured: ["featured"])
        let featuredWithoutCrops = await Self.post(featured: ["featured"], featuredWidths: [])

        #expect(
            withoutCrops.artwork(seed: "seed", width: 300).map(\.url.absoluteString) == [
                "https://storage.googleapis.com/wonderboymusic/2023/12/cover-a.jpg"
            ])
        #expect(
            featuredWithoutCrops.artwork(seed: "seed", width: 300).map(\.url.absoluteString) == [
                "https://storage.googleapis.com/wonderboymusic/2023/12/featured.jpg"
            ])
    }

    @Test func theSeedSetsTheOrder() async {
        let post = await Self.post(covers: (1...5).map { "cover-\($0)" })
        let order = { (seed: String) in post.artwork(seed: seed, width: 300).map(\.id) }

        #expect(order("list-a") == order("list-a"))
        #expect(order("list-a") != order("list-b"))
        #expect(Set(order("list-a")) == Set(order("list-b")))
    }
}
