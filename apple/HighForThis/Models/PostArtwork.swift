import Foundation
import HighForThisAPI

/// An image a post's row shows: one of the album covers in the post, or its featured image.
nonisolated struct PostArtworkImage: Hashable, Identifiable {
    let id: String
    let url: URL

    /// How many images a row has room for.
    static let maximumCount = 5

    /// An image's ID, and its URL at a width in pixels.
    fileprivate typealias Source = (id: String, url: (Int) -> URL?)

    fileprivate static func upload(_ id: String, in destination: String, fileName: @escaping (Int) -> String) -> Source {
        (id, { AppConfiguration.uploadURL(destination: destination, fileName: fileName($0)) })
    }

    /// `images` in an order set by `seed` alone: by the hash of the seed and each image's ID, FNV-1a over UTF-16 code
    /// units, as the website's post artwork orders them.
    fileprivate static func shuffled(_ images: [Source], seed: String) -> [Source] {
        images.enumerated()
            .map { (hash: hash("\(seed):\($1.id)"), offset: $0, image: $1) }
            .sorted { ($0.hash, $0.offset) < ($1.hash, $1.offset) }
            .map(\.image)
    }

    private static func hash(_ value: String) -> UInt32 {
        var hash: UInt32 = 2_166_136_261
        for unit in value.utf16 {
            hash ^= UInt32(unit)
            hash = hash &* 16_777_619
        }
        return hash
    }
}

nonisolated extension PostsQuery.Data.Posts.Edge.Node {
    /// The images the post's row shows, picked as the website's post cards pick them: each album cover and picture in
    /// the post once, or the featured images when it has none, as the narrowest crop at least `width` pixels wide, or
    /// `smallWidth` for a collage's small tiles, or the widest, or as it was uploaded when it has no crops. The seed
    /// shuffles them, so a list can show a different few each time it's opened, and the same ones while it's open.
    func artwork(seed: String, width: Int, smallWidth: Int? = nil) -> [PostArtworkImage] {
        var seen = Set<String>()
        let covers = (editorState?.root?.children ?? []).compactMap { child -> PostArtworkImage.Source? in
            if let album = child?.asAlbumNode?.album {
                guard let template = album.artwork.fragments.artwork_artwork.template else { return nil }
                return ("album-\(album.id)", { template.artwork(maximumWidth: $0)?.url })
            }
            guard let image = child?.asImageNode?.image else { return nil }
            return PostArtworkImage.upload(image.id, in: image.destination) { image.crops.best(forWidth: $0)?.fileName ?? image.fileName }
        }.filter { seen.insert($0.id).inserted }
        let featured = (featuredMedia ?? []).compactMap(\.asImageUpload).map { image in
            PostArtworkImage.upload(image.id, in: image.destination) { image.crops.best(forWidth: $0)?.fileName ?? image.fileName }
        }
        let images = PostArtworkImage.shuffled(covers.isEmpty ? featured : covers, seed: seed).prefix(PostArtworkImage.maximumCount)
        return images.enumerated().compactMap { index, image in
            // One or two are as tall as the collage, and so is the first of three or five.
            let isSmall = images.count == 4 || (images.count > 2 && index > 0)
            return image.url(isSmall ? smallWidth ?? width : width).map { PostArtworkImage(id: image.id, url: $0) }
        }
    }
}
