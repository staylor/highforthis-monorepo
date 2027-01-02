import HighForThisAPI
import SwiftUI

/// A show's day in the lists that head their shows by month, as the website's home page has it: the day of the month
/// in the accent color, over the day of the week.
struct DateBadge: View {
    let date: VenueDay
    @ScaledMetric(relativeTo: .title3) private var width: CGFloat = .readable(34)

    var body: some View {
        VStack(spacing: 0) {
            Text(date.formatted(.showDayNumber))
                .font(.app(.title3).weight(.bold))
                .monospacedDigit()
                .foregroundStyle(.rowAccent)
            Text(date.formatted(.showWeekday))
                .font(.app(.caption2).weight(.semibold))
                .textCase(.uppercase)
                .foregroundStyle(.secondaryText)
        }
        // As wide as the widest day, so the pictures and names beside the badges line up.
        .frame(minWidth: width)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(date.formatted(.showSpokenDay)))
    }
}

/// A show in a list of shows: its day, its main artist's picture, then its headline and venue, leaving out what all of
/// the list's shows have in common (`rowWords(in:)`). At accessibility text sizes the picture goes above the text, which
/// then has the row's width, and the day is spelled out over it.
struct ShowListRow: View {
    let show: ShowList_show
    /// The shows the list has, such as an artist's, whose rows needn't name the artist.
    let filter: ShowFilter
    /// Whether the row says what month the show is in, for a list that isn't headed by month.
    var showsMonth = false
    @ScaledMetric(relativeTo: .body) private var scaledImageSize: CGFloat = .readable(44)
    @Environment(\.displayScale) private var displayScale
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    /// The picture grows with the text, but not so much that it crowds the list.
    private var imageSize: CGFloat { min(scaledImageSize, .readable(72)) }

    var body: some View {
        let words = show.rowWords(in: filter)
        #if os(watchOS)
        RowLabel(eyebrow: Text(show.venueDay.formatted(.showDay)), title: words.title, detail: words.detail)
        #else
        if dynamicTypeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 8) {
                if words.hasPicture {
                    picture
                }
                RowLabel(eyebrow: Text(show.venueDay.formatted(.showDay)), title: words.title, detail: words.detail)
            }
        } else {
            HStack(spacing: .readable(12)) {
                DateBadge(date: show.venueDay)
                if words.hasPicture {
                    picture
                }
                RowLabel(
                    eyebrow: showsMonth ? Text(show.venueDay.formatted(.showMonth)) : nil, title: words.title, detail: words.detail)
            }
        }
        #endif
    }

    private var picture: some View {
        RemoteImage(
            url: show.headlinerArtwork(maximumWidth: Int((imageSize * displayScale).rounded(.up)))?.url,
            contentMode: .fill,
            placeholder: "music.mic"
        )
        .frame(width: imageSize, height: imageSize)
        .clipShape(.circle)
        .accessibilityHidden(true)
    }
}

/// Shows headed by month, each row with its day, as the show lists and an artist's or a venue's page set them. The
/// rows leave out what `filter` says all of them have in common, such as the artist whose shows they are. A Mac has an
/// artist's or a venue's several across, so there each says its own month.
struct ShowMonthSections: View {
    let shows: [ShowList_show]
    let filter: ShowFilter
    /// Whether a `SectionHeading` is over them already, so that the months are set smaller than it.
    var hasHeading = false

    var body: some View {
        let months = ShowMonth.months(from: shows)
        #if os(macOS)
        if filter.artist != nil || filter.venue != nil {
            // Most of these months have one show, which would leave the rest of its line empty.
            RowGrid { rows(months.flatMap(\.shows), showsMonth: true) }
        } else {
            sections(months)
        }
        #else
        sections(months)
        #endif
    }

    private func sections(_ months: [ShowMonth]) -> some View {
        ForEach(months) { month in
            HeadedRows {
                rows(month.shows)
            } heading: {
                heading(month.date.formatted(.showMonth))
            }
        }
    }

    private func rows(_ shows: [ShowList_show], showsMonth: Bool = false) -> some View {
        ForEach(shows, id: \.id) { show in
            RouteLink(.show(id: show.id, title: show.headline)) {
                ShowListRow(show: show, filter: filter, showsMonth: showsMonth)
            }
            .accessibilityIdentifier("show-\(show.id)")
        }
    }

    @ViewBuilder private func heading(_ month: String) -> some View {
        #if os(watchOS)
        Text(month)
        #else
        if hasHeading {
            Text(month)
                .eyebrowStyle()
                // In capitals on the screen, but not to VoiceOver.
                .accessibilityLabel(month)
                .accessibilityAddTraits(.isHeader)
        } else {
            SectionHeading(verbatim: month)
        }
        #endif
    }
}

/// An artist's or a venue's shows, set as the show lists set theirs: headed by month, each with its day. A heading over
/// them says which shows they are, and when there are more than the page asked for, a link after them opens the rest.
/// Without any, there's no heading either, as on the website.
struct DatedShowsSection: View {
    let title: LocalizedStringResource
    /// How many there are in all, for a heading that says so.
    var count: Int?
    let shows: DatedShowsSection_shows?
    /// The list of all of them, which the section links to when it has only some.
    let all: ShowFilter
    /// The artist's or the venue's name, which that list opens with.
    let name: String

    var body: some View {
        let rows = shows?.edges.map(\.node.fragments.showList_show) ?? []
        if !rows.isEmpty {
            SectionHeading(title, note: count.map { Text(.showCount($0)) })
                .padding(.top, 16)
                // Close to the shows it's over, which the month's heading already leaves room above
                .listRowInsets(.bottom, 0)
                .listRowSeparatorHidden()
            ShowMonthSections(shows: rows, filter: all, hasHeading: true)
            if shows?.pageInfo.hasNextPage == true {
                RouteLink(.viewAllShows, route: .shows(all, name: name))
                    .moreLink()
                    .accessibilityIdentifier(all.kind == .upcoming ? "view-all-upcoming" : "view-all-history")
            }
        }
    }
}
