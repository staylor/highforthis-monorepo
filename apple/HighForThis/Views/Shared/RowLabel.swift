import SwiftUI

/// A row's words, the same in every list: a title, with a line over it that says when or what it is, and a line or
/// two of detail under it.
struct RowLabel: View {
    var eyebrow: Text?
    let title: String
    var detail: String?
    /// How many lines the detail has room for, or nil for all of it.
    var detailLineLimit: Int?
    #if os(macOS)
    @Environment(\.isOnHoveredCard) private var isHovered
    #endif

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            eyebrow?.eyebrowStyle()
            Text(title)
                .font(.app(.headline))
                // A link colors its label, and a video's row is one.
                #if os(macOS)
            .foregroundStyle(isHovered ? AnyShapeStyle(.accentText) : AnyShapeStyle(.primary))
                #else
            .foregroundStyle(.primary)
                #endif
                .multilineTextAlignment(.leading)
            if let detail, !detail.isEmpty {
                Text(detail)
                    .font(.app(.subheadline))
                    .foregroundStyle(.secondaryText)
                    .multilineTextAlignment(.leading)
                    .lineLimit(detailLineLimit)
            }
        }
    }
}

#if os(macOS)
/// A card with its picture across the top, as the website's post cards have, over its words.
struct PictureCard<Picture: View, Words: View>: View {
    @ViewBuilder let picture: Picture
    @ViewBuilder let words: Words

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            picture
                .accessibilityHidden(true)
            words
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
        }
        // The pictures line up, however many lines the words beside them have.
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
}
#endif

/// A row that leads with its picture, as a video's or a post's does. At accessibility text sizes the picture goes
/// above the words, which then have the row's width, and the picture fills it.
struct PictureRow<Picture: View, Words: View>: View {
    /// How wide the picture is beside the words on a phone.
    let pictureWidth: CGFloat
    /// How wide it is where the row is wider, on iPad, Mac and Apple TV.
    let regularPictureWidth: CGFloat
    @ViewBuilder let picture: () -> Picture
    @ViewBuilder let words: Words
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    #if !os(watchOS)
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    #endif

    var body: some View {
        #if os(watchOS)
        words
        #else
        let stacked = dynamicTypeSize.isAccessibilitySize
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(spacing: .readable(12)))
        layout {
            picture()
                .frame(width: stacked ? nil : horizontalSizeClass == .regular ? .readable(regularPictureWidth) : pictureWidth)
                .clipShape(.rect(cornerRadius: 8))
                .accessibilityHidden(true)
            words
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, 4)
        #endif
    }
}
