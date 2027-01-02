import HighForThisAPI
import SwiftUI

struct VideoList: View {
    private let deepLink: DeepLinkStackRequest?
    @State private var feed = Feeds.videos()
    @State private var year: Int?

    init(deepLink: DeepLinkStackRequest? = nil) {
        self.deepLink = deepLink
        _year = State(initialValue: deepLink?.year)
    }

    var body: some View {
        FeedList(feed: feed, filter: VideoFilter(year: year), emptyTitle: .noVideos, systemImage: "video.slash") { videos in
            PageTitle(.videos)
            RowGrid(minimumWidth: 240) {
                ForEach(videos, id: \.id) { video in VideoLink(video: video, isCard: true) }
            }
        }
        .linkedYear(deepLink, selection: $year)
        .pageTitle(.videos)
        .toolbar {
            if !feed.years.isEmpty || year != nil {
                ToolbarItem { YearFilter(years: feed.years, selection: $year) }
            }
        }
    }
}

/// A video, which opens on YouTube. tvOS can't open it, so there it's only the thumbnail and title.
struct VideoLink: View {
    let video: Video_video
    /// Whether a Mac draws it as a card with the picture over the title, rather than beside it. Elsewhere it's always a row.
    var isCard = false

    var body: some View {
        link
            .accessibilityLabel(video.title)
            .accessibilityIdentifier("video-\(video.id)")
    }

    @ViewBuilder private var link: some View {
        #if os(tvOS) || os(watchOS)
        label
            .accessibilityElement(children: .ignore)
        #else
        Link(destination: video.youTubeURL) { label }
            #if os(macOS)
        .buttonStyle(CardButtonStyle(padding: isCard ? 0 : 14))
            #endif
            .accessibilityHint(.opensYouTube)
        #endif
    }

    @ViewBuilder private var label: some View {
        #if os(macOS)
        if isCard {
            PictureCard {
                thumbnail(width: 640)
                    .overlay { PlayBadge().scaleEffect(1.4) }
            } words: {
                RowLabel(title: video.title)
            }
        } else {
            row
        }
        #else
        row
        #endif
    }

    private var row: some View {
        PictureRow(pictureWidth: 120, regularPictureWidth: 160) {
            thumbnail(width: 480)
                .overlay { PlayBadge() }
        } words: {
            RowLabel(title: video.title)
        }
    }

    private func thumbnail(width: Int) -> some View {
        RemoteImage(url: video.thumbnails.best(forWidth: width).flatMap { URL.webURL($0.url) }, aspectRatio: 16 / 9, contentMode: .fill)
    }
}

/// The mark on a thumbnail that says tapping it plays a video, in the website's pink, which keeps a white symbol
/// readable in light and dark. tvOS can't play the video, so it has no mark.
private struct PlayBadge: View {
    var body: some View {
        #if !os(tvOS)
        Image(systemName: "play.fill")
            .font(.app(.caption))
            .foregroundStyle(.white)
            .padding(8)
            .background(Color.sitePink.opacity(0.9), in: .circle)
        #endif
    }
}

#Preview {
    NavigationStack { VideoList() }
}
