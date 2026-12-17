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
