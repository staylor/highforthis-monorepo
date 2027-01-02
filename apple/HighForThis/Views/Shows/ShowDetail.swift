import HighForThisAPI
import SwiftUI

struct ShowDetail: View {
    let id: String
    let title: String
    @State private var loadedTitle: String?

    var body: some View {
        QueryView(ShowQuery(id: id)) { data in
            if let show = data.show {
                PageList {
                    DetailIntro(hero: show.artwork.map(DetailHero.artwork)) {
                        DetailHeader(
                            eyebrow: venueScheduleLabel(day: show.schedule.localDate, time: show.schedule.localTime).map { Text($0) },
                            title: show.headline
                        ) {
                            if let website = show.url.flatMap(URL.webURL) {
                                DetailLinks {
                                    WebsiteButton(title: .eventWebsite, destination: website)
                                        .accessibilityIdentifier("event-website")
                                }
                            }
                        }
                    }
                    RowGrid {
                        ForEach(show.artists, id: \.id) { artist in
                            RouteLink(.artist(slug: artist.slug, name: artist.name)) {
                                #if os(macOS)
                                NamedRow(name: artist.name, template: artist.appleMusic?.artwork?.fragments.artwork_artwork.template) {
                                    RowLabel(eyebrow: Text(.artist), title: artist.name)
                                }
                                #else
                                Label(artist.name, systemImage: "music.mic")
                                #endif
                            }
                            .accessibilityIdentifier("artist-\(artist.slug)")
                        }
                        RouteLink(.venue(slug: show.venue.slug, name: show.venue.name)) {
                            #if os(macOS)
                            NamedRow(name: show.venue.name) {
                                RowLabel(eyebrow: Text(.venue), title: show.venue.name)
                            }
                            #else
                            Label(show.venue.name, systemImage: "mappin.and.ellipse")
                            #endif
                        }
                        .accessibilityIdentifier("venue-\(show.venue.slug)")
                    }
                }
                .rowLabelSpacing()
                .onChange(of: show.headline, initial: true) { loadedTitle = $1 }
            } else {
                NotFoundView()
            }
        }
        .detailTitle(loadedTitle ?? title)
    }
}

extension ShowQuery.Data.Show {
    /// The first artist's artwork that Apple Music has.
    fileprivate var artwork: ArtworkTemplate? {
        artists.lazy.compactMap(\.appleMusic?.artwork?.fragments.artwork_artwork.template).first
    }
}

#Preview {
    NavigationStack {
        ShowDetail(id: "cmrim0x9jlu5l0mnsp5kou3nb", title: "Jeff Tweedy")
    }
}
