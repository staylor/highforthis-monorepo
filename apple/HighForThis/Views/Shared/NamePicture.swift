import SwiftUI

/// An artist's picture, or the name's initials when there's none, as a venue always has, as the website shows them.
struct NamePicture: View {
    let name: String
    let artwork: Artwork?
    let size: CGFloat

    var body: some View {
        Group {
            if let artwork {
                RemoteImage(url: artwork.url, contentMode: .fill, placeholder: "music.mic")
            } else {
                Circle()
                    .fill(.fill.secondary)
                    .overlay {
                        Text(verbatim: name.initials)
                            .font(.system(size: size * 0.36, weight: .heavy))
                            .foregroundStyle(.accentText)
                            .lineLimit(1)
                            .minimumScaleFactor(0.5)
                            .padding(size * 0.14)
                    }
            }
        }
        .frame(width: size, height: size)
        .clipShape(.circle)
        .accessibilityHidden(true)
    }
}

/// A row with an artist's picture, or initials, before its words. At accessibility text sizes the picture goes above
/// the words, which then have the row's width, as in the show lists.
struct NamedRow<Words: View>: View {
    let name: String
    var template: ArtworkTemplate?
    @ViewBuilder let words: Words
    @ScaledMetric(relativeTo: .body) private var scaledPictureSize: CGFloat = .readable(44)
    @Environment(\.displayScale) private var displayScale
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    /// The picture grows with the text, but not so much that it crowds the list.
    private var pictureSize: CGFloat { min(scaledPictureSize, .readable(72)) }

    var body: some View {
        let layout =
            dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: .readable(12)))
        layout {
            NamePicture(name: name, artwork: template?.filling(square: pictureSize, scale: displayScale), size: pictureSize)
            words
        }
    }
}
