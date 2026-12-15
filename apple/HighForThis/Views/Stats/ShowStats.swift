import HighForThisAPI
import SwiftUI

/// Who and where we've seen most, as the website's stats pages have it: how many shows, artists and venues there have
/// been, the artists or venues seen most, ranked, with a bar for how many shows each had, and everyone else under how
/// many shows they had, billed like a festival poster. The query asks for the artists' stats and the venues' at once,
/// so choosing between them doesn't wait for another request.
struct ShowStats: View {
    private let deepLink: DeepLinkStackRequest?
    @State private var subject: StatsSubject

    init(subject: StatsSubject = .artists, deepLink: DeepLinkStackRequest? = nil) {
        self.deepLink = deepLink
        _subject = State(initialValue: subject)
    }

    var body: some View {
        QueryView(ShowStatsQuery(leaders: Int32(StatsBoard.leaderLimit))) { data in
            let board = StatsBoard(data, subject: subject)
            ScrollView {
                VStack(alignment: .leading, spacing: 36) {
                    DetailHeader(eyebrow: Text(.statsEyebrow), title: String(inAppLanguage: .showStatsTitle)) {
                        Picker(.statsFor, selection: $subject) {
                            Text(.artists).tag(StatsSubject.artists)
                            Text(.venues).tag(StatsSubject.venues)
                        }
                        .pickerStyle(.segmented)
                        .labelsHidden()
                        .fixedSize()
                        .accessibilityIdentifier("stats-subject")
                    }
                    StatsTotals(totals: data.showTotals)
                    if !board.leaders.isEmpty {
                        StatsLeaderboard(board: board, subject: subject)
                    }
                    if !board.tiers.isEmpty {
                        StatsLineup(tiers: board.tiers, subject: subject)
                    }
                }
                .frame(maxWidth: .readable(760), alignment: .leading)
                .padding()
                .frame(maxWidth: .infinity)
            }
        }
        .detailTitle(String(inAppLanguage: .showStatsTitle))
        .onChange(of: deepLink) { _, request in
            if let linked = request?.statsSubject { subject = linked }
        }
    }
}

/// How many shows, artists and venues there have been, and since when: four across where they fit, and otherwise two.
private struct StatsTotals: View {
    let totals: ShowStatsQuery.Data.ShowTotals

    private var tiles: [StatsTotal] {
        var tiles = [
            StatsTotal(label: .shows, value: totals.shows.formatted(.number.locale(AppLanguage.locale))),
            StatsTotal(label: .artists, value: totals.artists.formatted(.number.locale(AppLanguage.locale))),
            StatsTotal(label: .venues, value: totals.venues.formatted(.number.locale(AppLanguage.locale))),
        ]
        if let year = totals.firstYear {
            tiles.append(StatsTotal(label: .since, value: String(year)))
        }
        return tiles
    }

    var body: some View {
        let tiles = tiles
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) {
                ForEach(tiles.indices, id: \.self) { tiles[$0] }
            }
            Grid(horizontalSpacing: 12, verticalSpacing: 12) {
                ForEach(Array(stride(from: 0, to: tiles.count, by: 2)), id: \.self) { start in
                    GridRow {
                        ForEach(start..<min(start + 2, tiles.count), id: \.self) { tiles[$0] }
                    }
                }
            }
            VStack(spacing: 12) {
                ForEach(tiles.indices, id: \.self) { tiles[$0] }
            }
        }
    }
}

private struct StatsTotal: View {
    let label: LocalizedStringResource
    let value: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(.caption.weight(.bold))
                .tracking(1)
                .textCase(.uppercase)
                .foregroundStyle(.secondaryText)
            Text(verbatim: value)
                .font(.largeTitle.weight(.heavy))
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
        .frame(minWidth: .readable(132), maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(.fill.quaternary, in: .rect(cornerRadius: 16))
        .accessibilityElement(children: .combine)
    }
}

/// The artists seen most, or the venues been to most, ranked, each with a bar for its shows next to the most any had.
/// The podium's three have bigger pictures, as the website puts them on a podium.
private struct StatsLeaderboard: View {
    let board: StatsBoard
    let subject: StatsSubject

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            SectionHeading(subject == .artists ? .mostSeen : .mostVisited)
            ForEach(board.leaders) { leader in
                RouteLink(leader.entity.route) {
                    StatsLeaderRow(leader: leader, most: board.most)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("stats-\(leader.entity.slug)")
            }
        }
    }
}

/// A leader's rank, picture, name, years and shows. At accessibility text sizes the rank and picture go above the
/// words, which then have the row's width.
private struct StatsLeaderRow: View {
    let leader: StatsLeader
    let most: Int
    @ScaledMetric(relativeTo: .body) private var scaledPictureSize: CGFloat = .readable(44)
    @ScaledMetric(relativeTo: .title3) private var rankWidth: CGFloat = .readable(30)
    @Environment(\.displayScale) private var displayScale
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    /// The picture grows with the text, but not so much that it crowds the list, and the podium's are bigger.
    private var pictureSize: CGFloat { min(scaledPictureSize, .readable(72)) * (leader.isOnThePodium ? 1.4 : 1) }

    /// As wide as the podium's pictures, so every row's name and bar start in line.
    private var pictureColumnWidth: CGFloat { min(scaledPictureSize, .readable(72)) * 1.4 }

    var body: some View {
        Group {
            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 12) {
                        rank
                        picture
                    }
                    words
                    count
                }
            } else {
                HStack(spacing: .readable(12)) {
                    rank.frame(minWidth: rankWidth, alignment: .trailing)
                    picture.frame(width: pictureColumnWidth)
                    words
                    count
                }
            }
        }
        .padding(.vertical, 6)
        .contentShape(.rect)
    }

    private var rank: some View {
        Text(leader.rank, format: .number)
            .font(.title3.weight(.heavy))
            .monospacedDigit()
            .foregroundStyle(leader.isOnThePodium ? AnyShapeStyle(.tint) : AnyShapeStyle(.secondaryText))
            .accessibilityLabel(Text(.rank(leader.rank)))
    }

    private var picture: some View {
        StatsPicture(
            entity: leader.entity,
            artwork: leader.artwork(maximumWidth: Int((pictureSize * displayScale).rounded(.up))),
            size: pictureSize
        )
    }

    private var words: some View {
        VStack(alignment: .leading, spacing: 6) {
            RowLabel(title: leader.entity.name, detail: detail)
            StatsBar(fraction: most > 0 ? Double(leader.count) / Double(most) : 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// Where a venue is, and the years of the first show and the latest.
    private var detail: String {
        leader.place.map { String(inAppLanguage: .placeAndYears($0, leader.yearsText)) } ?? leader.yearsText
    }

    private var count: some View {
        Text(leader.count, format: .number)
            .font(.title2.weight(.heavy))
            .monospacedDigit()
            .accessibilityLabel(Text(.showCount(leader.count)))
    }
}

/// How many shows a leader had, as a bar as long as that is next to the most any had.
private struct StatsBar: View {
    let fraction: Double

    var body: some View {
        Capsule()
            .fill(.tint.opacity(0.15))
            .frame(height: 6)
            .overlay(alignment: .leading) {
                GeometryReader { proxy in
                    Capsule()
                        .fill(.tint)
                        .frame(width: max(proxy.size.height, proxy.size.width * min(max(fraction, 0), 1)))
                }
            }
            .accessibilityHidden(true)
    }
}

/// An artist's picture, or its initials when it has none, as a venue always does, as the website shows them.
private struct StatsPicture: View {
    let entity: StatsEntity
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
                        Text(verbatim: entity.initials)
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

/// Everyone after the leaders, under how many shows each had, billed like a festival poster: the more shows, the bigger
/// the names.
private struct StatsLineup: View {
    let tiers: [StatsTier]
    let subject: StatsSubject

    /// Half the space between two lines of names, which each name's link takes so that the smallest are easier to tap.
    private let linkPadding: CGFloat = 4

    var body: some View {
        VStack(spacing: 20) {
            SectionHeading(subject == .artists ? .alsoOnTheBill : .everywhereElse)
            ForEach(tiers) { tier in
                VStack(spacing: 12) {
                    StatsTierName(count: tier.count)
                    FlowLayout(spacing: .readable(10), lineSpacing: 0) {
                        ForEach(Array(tier.entities.enumerated()), id: \.element.id) { index, entity in
                            HStack(spacing: .readable(10)) {
                                if index > 0 {
                                    Text(verbatim: "★")
                                        .foregroundStyle(.tint)
                                        .accessibilityHidden(true)
                                }
                                RouteLink(entity.route) {
                                    Text(entity.name)
                                        .multilineTextAlignment(.center)
                                        .padding(.vertical, linkPadding)
                                        .contentShape(.rect)
                                        // In capitals on the screen, but not to VoiceOver
                                        .accessibilityLabel(entity.name)
                                }
                                .buttonStyle(.plain)
                                .accessibilityIdentifier("stats-\(entity.slug)")
                            }
                        }
                    }
                    .padding(.vertical, -linkPadding)
                    .font(tier.font.weight(.heavy))
                    .textCase(.uppercase)
                }
            }
        }
        .padding()
        .background(.fill.quinary, in: .rect(cornerRadius: 24))
    }
}

/// A tier's name between two rules: Once, Twice, or how many times.
private struct StatsTierName: View {
    let count: Int

    var body: some View {
        HStack(spacing: 12) {
            rule
            Text(title)
                .font(.caption.weight(.heavy))
                .tracking(3)
                .textCase(.uppercase)
                .foregroundStyle(.accentText)
                .fixedSize()
                .accessibilityAddTraits(.isHeader)
            rule
        }
    }

    private var title: LocalizedStringResource {
        switch count {
        case 1: .once
        case 2: .twice
        default: .timesCount(count)
        }
    }

    private var rule: some View {
        Rectangle()
            .fill(.separator)
            .frame(height: 1)
            .accessibilityHidden(true)
    }
}

extension StatsTier {
    /// The more shows a tier had, the bigger its names, as a poster bills its headliners.
    fileprivate var font: Font {
        switch count {
        case 1: .subheadline
        case 2: .body
        case 3: .title3
        default: .title2
        }
    }
}

#Preview {
    NavigationStack { ShowStats() }
}
