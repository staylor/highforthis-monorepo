import HighForThisAPI
import SwiftUI

/// Who and where we've seen most, as the website's stats pages have it: how many shows, artists and venues there have
/// been, the artists or venues seen most, ranked, with a bar for how many shows each had, and everyone else under how
/// many shows they had, billed like a festival poster. The query asks for the artists' stats and the venues' at once,
/// so choosing between them doesn't wait for another request.
struct ShowStats: View {
    private let deepLink: DeepLinkStackRequest?
    private let openScreens: OpenScreens?
    @State private var subject: StatsSubject

    init(subject: StatsSubject = .artists, deepLink: DeepLinkStackRequest? = nil, openScreens: OpenScreens? = nil) {
        self.deepLink = deepLink
        self.openScreens = openScreens
        _subject = State(initialValue: subject)
    }

    var body: some View {
        QueryView(ShowStatsQuery(leaders: Int32(StatsBoard.leaderLimit))) { data in
            let board = StatsBoard(data, subject: subject)
            ScrollView {
                VStack(alignment: .leading, spacing: 36) {
                    DetailHeader(eyebrow: Text(.statsEyebrow), title: String(inAppLanguage: .showStatsTitle), opensSection: true) {
                        picker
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
                #if os(macOS)
                .macPage()
                #else
                .frame(maxWidth: .readable(760), alignment: .leading)
                .padding()
                .frame(maxWidth: .infinity)
                #endif
            }
        }
        .detailTitle(String(inAppLanguage: .showStatsTitle))
        .onChange(of: deepLink) { _, request in
            if let linked = request?.statsSubject { subject = linked }
        }
        .onChange(of: subject, initial: true) { openScreens?.statsSubject = subject }
    }

    private var picker: some View {
        #if os(macOS)
        ChoiceBar(title: .statsFor, choices: [(value: .artists, name: .artists), (value: .venues, name: .venues)], selection: $subject)
        #else
        Picker(.statsFor, selection: $subject) {
            Text(.artists).tag(StatsSubject.artists)
            Text(.venues).tag(StatsSubject.venues)
        }
        .pickerStyle(.segmented)
        .labelsHidden()
        .fixedSize()
        #endif
    }
}

/// How many shows, artists and venues there have been, and since when: four across where they fit, and otherwise two.
private struct StatsTotals: View {
    let totals: ShowStatsQuery.Data.ShowTotals

    var body: some View {
        let shows = StatsTotal(label: .shows, value: totals.shows.formatted(.number.locale(AppLanguage.locale)))
        let artists = StatsTotal(label: .artists, value: totals.artists.formatted(.number.locale(AppLanguage.locale)))
        let venues = StatsTotal(label: .venues, value: totals.venues.formatted(.number.locale(AppLanguage.locale)))
        let since = totals.firstYear.map { StatsTotal(label: .since, value: String($0)) }
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) {
                shows
                artists
                venues
                since
            }
            Grid(horizontalSpacing: 12, verticalSpacing: 12) {
                GridRow {
                    shows
                    artists
                }
                GridRow {
                    venues
                    since
                }
            }
            VStack(spacing: 12) {
                shows
                artists
                venues
                since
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
                .font(.app(.caption).weight(.bold))
                .tracking(1)
                .textCase(.uppercase)
                .foregroundStyle(.secondaryText)
            Text(verbatim: value)
                .font(.app(.largeTitle).weight(.heavy))
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.6)
        }
        .frame(minWidth: .readable(132), maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .panel(.fill.quaternary, cornerRadius: 16)
        .accessibilityElement(children: .combine)
    }
}

/// The artists seen most, or the venues been to most, ranked, each with a bar for its shows next to the most any had.
/// The podium's three have bigger pictures, as the website puts them on a podium.
private struct StatsLeaderboard: View {
    let board: StatsBoard
    let subject: StatsSubject

    var body: some View {
        VStack(alignment: .leading, spacing: .aroundLinks(8, onTV: 32)) {
            SectionHeading(subject == .artists ? .mostSeen : .mostVisited)
            #if os(macOS)
            VStack(alignment: .leading, spacing: MacPage.gap) {
                // The podium where there's room for it
                ViewThatFits(in: .horizontal) {
                    StatsPodium(leaders: Array(board.leaders.prefix(3)))
                    grid(board.leaders.prefix(3))
                }
                grid(board.leaders.dropFirst(3))
            }
            .padding(.top, 8)
            #else
            // On Apple TV, as far apart as the history's rows
            VStack(alignment: .leading, spacing: .aroundLinks(8, onTV: 48)) { rows(board.leaders) }
            #endif
        }
    }

    private func rows(_ leaders: some RandomAccessCollection<StatsLeader>) -> some View {
        ForEach(leaders) { leader in
            RouteLink(leader.entity.route) {
                StatsLeaderRow(leader: leader, most: board.most)
            }
            #if os(macOS)
            .buttonStyle(CardButtonStyle())
            #else
            .buttonStyle(.plain)
            #endif
            .accessibilityIdentifier("stats-\(leader.entity.slug)")
        }
    }

    #if os(macOS)
    private func grid(_ leaders: ArraySlice<StatsLeader>) -> some View {
        RowGrid(minimumWidth: 380) { rows(leaders) }
    }
    #endif
}

#if os(macOS)
/// The three seen most, as the website's podium has them: the first in the middle, raised, on pink.
private struct StatsPodium: View {
    let leaders: [StatsLeader]

    var body: some View {
        HStack(alignment: .bottom, spacing: 16) {
            // The second on the left, and the third on the right
            ForEach([1, 0, 2].filter { $0 < leaders.count }, id: \.self) { place in
                let leader = leaders[place]
                let isWinner = place == 0
                RouteLink(leader.entity.route) {
                    StatsPodiumPlace(leader: leader, isWinner: isWinner)
                }
                .buttonStyle(CardButtonStyle(padding: 0, cornerRadius: 20))
                .shadow(color: isWinner ? .sitePink.opacity(0.35) : .clear, radius: 18, y: 12)
                .fixedSize(horizontal: false, vertical: true)
                .frame(minWidth: 200, idealWidth: 200, maxWidth: .infinity)
                // In the order of their ranks, and not from left to right
                .accessibilitySortPriority(Double(3 - place))
                .accessibilityIdentifier("stats-\(leader.entity.slug)")
            }
        }
        .accessibilityElement(children: .contain)
        // The winner's glow
        .padding(.bottom, 16)
    }
}

private struct StatsPodiumPlace: View {
    let leader: StatsLeader
    let isWinner: Bool
    @Environment(\.displayScale) private var displayScale
    @Environment(\.colorSchemeContrast) private var contrast

    private var maximumPictureSize: CGFloat { isWinner ? 152 : 112 }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            // The rank keeps a column of its own so even the winner's picture can't cover it in a narrow window.
            HStack(alignment: .top, spacing: 8) {
                picture
                    .aspectRatio(1, contentMode: .fit)
                    .frame(maxWidth: maximumPictureSize)
                    .layoutPriority(1)
                    .accessibilityHidden(true)
                Text(leader.rank, format: .number)
                    .font(.custom(TitleType.name, size: 130))
                    .foregroundStyle(isWinner ? AnyShapeStyle(.white) : .rowAccent)
                    .opacity(contrast == .increased ? 1 : 0.75)
                    .lineLimit(1)
                    .minimumScaleFactor(0.4)
                    .frame(minWidth: isWinner ? 52 : 72, maxWidth: .infinity, alignment: .trailing)
                    .padding(.vertical, -20)
                    .accessibilityLabel(Text(.rank(leader.rank)))
            }
            .padding(.trailing, -12)
            VStack(alignment: .leading, spacing: 4) {
                Text(leader.entity.name)
                    .font(.app(isWinner ? .title2 : .title3).weight(.heavy))
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                if let place = leader.place {
                    Text(place)
                        .foregroundStyle(secondary)
                }
                Text(.showCount(leader.count))
                    .font(.system(size: isWinner ? 30 : 24, weight: .black))
                    .padding(.top, 4)
                Text(verbatim: leader.yearsText)
                    .foregroundStyle(secondary)
            }
            .font(.app(.subheadline).weight(.medium))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .padding(.vertical, isWinner ? 8 : 0)
        .background {
            if isWinner {
                LinearGradient(
                    colors: [.sitePink, Color(red: 140 / 255, green: 0, blue: 80 / 255)], startPoint: .topLeading, endPoint: .bottomTrailing
                )
            }
        }
        .foregroundStyle(isWinner ? AnyShapeStyle(.white) : AnyShapeStyle(.primary))
    }

    private var secondary: AnyShapeStyle {
        isWinner ? AnyShapeStyle(.white.opacity(0.85)) : AnyShapeStyle(.secondaryText)
    }

    /// An artist's picture, or the initials in the website's title type, as a venue always has.
    @ViewBuilder private var picture: some View {
        if let artwork = leader.artwork(maximumWidth: Int((maximumPictureSize * displayScale).rounded(.up))) {
            RemoteImage(url: artwork.url, contentMode: .fill, placeholder: "music.mic")
                .clipShape(.rect(cornerRadius: 14))
                // Only a picture has one: it would show through the initials' ground.
                .shadow(color: .black.opacity(0.3), radius: 10, y: 6)
        } else {
            RoundedRectangle(cornerRadius: 14)
                .fill(isWinner ? AnyShapeStyle(.white.opacity(0.16)) : AnyShapeStyle(Color.sitePink.opacity(0.1)))
                .overlay {
                    Text(verbatim: leader.entity.name.initials)
                        .font(.custom(TitleType.name, size: maximumPictureSize * 0.3))
                        .foregroundStyle(isWinner ? Color.white : .sitePink)
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)
                        .padding(8)
                }
        }
    }
}
#endif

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
            .font(.app(.title3).weight(.heavy))
            .monospacedDigit()
            .foregroundStyle(leader.isOnThePodium ? .rowAccent : AnyShapeStyle(.secondaryText))
            .accessibilityLabel(Text(.rank(leader.rank)))
    }

    private var picture: some View {
        NamePicture(
            name: leader.entity.name,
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
            .font(.app(.title2).weight(.heavy))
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

/// Everyone after the leaders, under how many shows each had, billed like a festival poster: the more shows, the bigger
/// the names.
private struct StatsLineup: View {
    let tiers: [StatsTier]
    let subject: StatsSubject

    /// Half the space between two lines of names, which each name's link takes so that the smallest are easier to tap.
    private let linkPadding: CGFloat = 4

    /// The space on either side of the star between two names
    private let starSpacing: CGFloat = .aroundLinks(10, onTV: 40)

    var body: some View {
        VStack(spacing: .aroundLinks(20, onTV: 40)) {
            heading
            ForEach(tiers) { tier in
                VStack(spacing: .aroundLinks(12, onTV: 36)) {
                    StatsTierName(count: tier.count)
                    lineupFlow(for: tier)
                        .padding(.vertical, -linkPadding)
                        .font(tier.font.weight(.heavy))
                        .textCase(.uppercase)
                }
            }
        }
        #if os(macOS)
        .padding(28)
        #else
        .padding(.aroundLinks(16, onTV: 40))
        #endif
        .panel(.fill.quinary, cornerRadius: 24, glowCenter: .top, glowRadius: 480)
    }

    private var heading: some View {
        let title: LocalizedStringResource = subject == .artists ? .alsoOnTheBill : .everywhereElse
        #if os(macOS)
        // At the top of the poster, as the website has it
        return Text(title)
            .font(.sectionTitle)
            .multilineTextAlignment(.center)
            .lineLimit(2)
            .minimumScaleFactor(0.5)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity)
            .accessibilityAddTraits(.isHeader)
        #else
        return SectionHeading(title)
        #endif
    }

    @ViewBuilder private func lineupFlow(for tier: StatsTier) -> some View {
        #if os(tvOS)
        FlowLayout(spacing: starSpacing, lineSpacing: .aroundLinks(0, onTV: 28), fillsLines: true) {
            ForEach(tier.entities.enumerated(), id: \.element.id) { index, entity in
                LineItem { lineupItem(index: index, entity: entity) }
                    .focusSectionOnTV()
            }
        }
        #else
        FlowLayout(spacing: starSpacing, lineSpacing: 0) {
            ForEach(tier.entities.enumerated(), id: \.element.id) { index, entity in
                lineupItem(index: index, entity: entity)
            }
        }
        #endif
    }

    private func lineupItem(index: Int, entity: StatsEntity) -> some View {
        HStack(spacing: starSpacing) {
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
            #if os(macOS)
            .buttonStyle(TextLinkStyle())
            #else
            .buttonStyle(.plain)
            #endif
            .accessibilityIdentifier("stats-\(entity.slug)")
        }
    }
}

/// A tier's name between two rules: Once, Twice, or how many times.
private struct StatsTierName: View {
    let count: Int

    var body: some View {
        HStack(spacing: 12) {
            rule
            Text(title)
                .font(.app(.caption).weight(.heavy))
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
        case 1: .app(.subheadline)
        case 2: .app(.body)
        case 3: .app(.title3)
        default: .app(.title2)
        }
    }
}

#Preview {
    NavigationStack { ShowStats() }
}
