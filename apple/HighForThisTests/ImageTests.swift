import ApolloTestSupport
import Foundation
import HighForThisAPI
import HighForThisAPITestMocks
import Testing

@testable import HighForThis

struct ImageTests {
    private nonisolated struct Rendition: ImageRendition {
        let width: Int
    }

    @Test func `Artwork is scaled down to the maximum width`() throws {
        let artwork = try #require(Artwork(template: "https://example.com/cover.jpg/{w}x{h}bb.jpg", width: 3000, height: 2000))
        #expect(artwork.url.absoluteString == "https://example.com/cover.jpg/1500x1000bb.webp")
        #expect(artwork.aspectRatio == 1.5)
    }

    @Test func `Small artwork keeps its size`() throws {
        let artwork = try #require(Artwork(template: "https://example.com/{w}x{h}bb.jpg", width: 600, height: 400))
        #expect(artwork.url.absoluteString == "https://example.com/600x400bb.webp")
    }

    private nonisolated static let incompleteArtwork: [(template: String?, width: Int?, height: Int?)] = [
        (nil, 100, 100),
        ("https://example.com/{w}x{h}bb.jpg", nil, 100),
        ("https://example.com/{w}x{h}bb.jpg", 100, 0),
    ]

    @Test(arguments: incompleteArtwork)
    func `Artwork needs a template and a size`(artwork: (template: String?, width: Int?, height: Int?)) {
        #expect(Artwork(template: artwork.template, width: artwork.width, height: artwork.height) == nil)
        #expect(ArtworkTemplate(template: artwork.template, width: artwork.width, height: artwork.height) == nil)
    }

    private nonisolated static let template = "https://example.com/{w}x{h}bb.jpg"

    // The square beside a detail screen's header, as an iPad draws it
    @Test func `Artwork filling a square is downloaded at the square's size`() throws {
        let square = try #require(ArtworkTemplate(template: Self.template, width: 3000, height: 3000))
        #expect(square.filling(square: 260, scale: 2)?.url.absoluteString == "https://example.com/520x520bb.webp")
        // Artwork wider than it's tall is as tall as the square, so wider than it
        let wide = try #require(ArtworkTemplate(template: Self.template, width: 3000, height: 2000))
        #expect(wide.filling(square: 260, scale: 2)?.url.absoluteString == "https://example.com/780x520bb.webp")
    }

    // Across a phone's screen, in a frame no taller than 440 points
    @Test func `Artwork across the screen is downloaded no bigger than its frame`() throws {
        let square = try #require(ArtworkTemplate(template: Self.template, width: 3000, height: 3000))
        #expect(square.fitting(height: 440, scale: 3)?.url.absoluteString == "https://example.com/1320x1320bb.webp")
        let tall = try #require(ArtworkTemplate(template: Self.template, width: 1000, height: 4000))
        #expect(tall.fitting(height: 440, scale: 3)?.url.absoluteString == "https://example.com/330x1320bb.webp")
    }

    @Test func `Artwork is never downloaded bigger than the largest, or than it is`() throws {
        let wide = try #require(ArtworkTemplate(template: Self.template, width: 4000, height: 1000))
        #expect(wide.fitting(height: 440, scale: 3)?.url.absoluteString == "https://example.com/1500x375bb.webp")
        let small = try #require(ArtworkTemplate(template: Self.template, width: 400, height: 400))
        #expect(small.fitting(height: 440, scale: 3)?.url.absoluteString == "https://example.com/400x400bb.webp")
    }

    @Test func `The best rendition is the narrowest that is wide enough`() {
        #expect([300, 1200, 640, 150].map(Rendition.init).best(forWidth: 360)?.width == 640)
    }

    @Test func `The best rendition falls back to the widest`() {
        #expect([150, 300].map(Rendition.init).best(forWidth: 360)?.width == 300)
        #expect([Rendition]().best(forWidth: 360) == nil)
    }

    @Test func `Portrait artwork bounds both dimensions`() throws {
        let artwork = try #require(Artwork(template: "https://example.com/{w}x{h}.jpg", width: 1000, height: 4000))
        #expect(artwork.url.absoluteString == "https://example.com/375x1500.webp")
        #expect(artwork.aspectRatio == 0.25)
    }

    @Test func `Invalid image dimensions are rejected`() {
        #expect(Artwork(template: "https://example.com/{w}x{h}.jpg", width: 100, height: 100, maximumWidth: 0) == nil)
        #expect([0, -50].map(Rendition.init).best(forWidth: 300) == nil)
    }

    @Test(arguments: ["", "relative/path", "javascript:alert(1)", "file:///etc/passwd", "https://user:password@example.com"])
    func `External links require web URLs`(_ value: String) {
        #expect(URL.webURL(value) == nil)
    }

    @Test(arguments: ["https://example.com/artist", "http://example.com"])
    func `External links allow HTTPS and HTTP`(_ value: String) {
        #expect(URL.webURL(value)?.host == "example.com")
    }

    @Test func `Uploads are in the CMS bucket`() {
        let url = AppConfiguration.uploadURL(destination: "2023/12", fileName: "8f0d347b0c91317f-640x0.jpg")
        #expect(url?.absoluteString == "https://storage.googleapis.com/wonderboymusic/2023/12/8f0d347b0c91317f-640x0.jpg")
    }

    @Test(arguments: [("../other-bucket", "x.jpg"), ("2023/12", "../../other-bucket/x.jpg"), ("2023/12", ".."), ("2023/12", "")])
    func `Uploads cannot leave the CMS bucket`(destination: String, fileName: String) {
        #expect(AppConfiguration.uploadURL(destination: destination, fileName: fileName) == nil)
    }

    @Test func `Videos open on YouTube`() async {
        let video = await Video_video.from(Mock<Video>(dataId: "fbFeM3QW8Cc"))
        #expect(video.youTubeURL.absoluteString == "https://www.youtube.com/watch?v=fbFeM3QW8Cc")
    }
}
