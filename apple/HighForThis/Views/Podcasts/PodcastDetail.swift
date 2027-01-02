import HighForThisAPI
import SwiftUI

struct PodcastDetail: View {
    let id: String
    let title: String
    @State private var loadedTitle: String?

    var body: some View {
        QueryView(PodcastQuery(id: id)) { data in
            if let podcast = data.podcast {
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        DetailHeader(eyebrow: eyebrow(of: podcast), title: podcast.title)
                        // Play comes before the notes, which can run past the bottom of the screen. On tvOS the
                        // remote can only reach controls, so it's also what takes focus.
                        playback(podcast)
                        Text(podcast.description)
                            .selectableText()
                    }
                    #if os(macOS)
                    .lineSpacing(4)
                    .macPage(width: 680)
                    #else
                    .frame(maxWidth: .readable(640), alignment: .leading)
                    .padding()
                    .frame(maxWidth: .infinity)
                    #endif
                }
                .onChange(of: podcast.title, initial: true) { loadedTitle = $1 }
            } else {
                NotFoundView()
            }
        }
        .detailTitle(loadedTitle ?? title)
    }

    private func eyebrow(of podcast: PodcastQuery.Data.Podcast) -> Text? {
        Text(
            posted: podcast.date.map { Date(apiTimestamp: $0).formatted(.postedDay) },
            length: EpisodeText.length(seconds: podcast.audio?.duration, width: .wide)
        )
    }

    @ViewBuilder private func playback(_ podcast: PodcastQuery.Data.Podcast) -> some View {
        if let episode = PodcastPlayer.Episode(podcast) {
            PlaybackControls(episode: episode)
                .frame(maxWidth: .infinity)
                #if os(macOS)
            .padding(24)
            .panel(.background, cornerRadius: 16, glowCenter: .top, glowRadius: 260)
                #else
            .padding(.vertical, 4)
                #endif
        } else {
            Label(.audioUnavailable, systemImage: "speaker.slash")
                .foregroundStyle(.secondaryText)
        }
    }
}
