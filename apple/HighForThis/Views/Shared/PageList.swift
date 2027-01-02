import SwiftUI

/// A screen's rows. On a Mac they're cards on a page, as on the website, with room around them: a Mac's own list runs
/// its rows together from one edge of the window to the other.
struct PageList<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        #if os(macOS)
        ScrollView {
            LazyVStack(alignment: .leading, spacing: MacPage.gap) { content }
                .buttonStyle(CardButtonStyle())
                .macPage()
        }
        #else
        List { content }
            .listStyle(.plain)
        #endif
    }
}

/// Rows of the same kind, one under another, or on a Mac, as many across as there's room for.
struct RowGrid<Rows: View>: View {
    private let minimumWidth: CGFloat
    private let rows: Rows

    /// `minimumWidth` is the narrowest a row's card may be where there's more than one across.
    init(minimumWidth: CGFloat = 300, @ViewBuilder rows: () -> Rows) {
        self.minimumWidth = minimumWidth
        self.rows = rows()
    }

    var body: some View {
        #if os(macOS)
        LazyVGrid(
            columns: [GridItem(.adaptive(minimum: minimumWidth), spacing: MacPage.gap, alignment: .top)], alignment: .leading,
            spacing: MacPage.gap
        ) { rows }
        #else
        rows
        #endif
    }
}

/// The title that a tab's first screen opens with on a Mac, and a list that Places opens, in the website's title type.
/// iPhone, iPad and Apple TV have it in the bar, which `pageTitle(_:)` sets.
struct PageTitle: View {
    private let title: LocalizedStringResource

    init(_ title: LocalizedStringResource) {
        self.title = title
    }

    var body: some View {
        #if os(macOS)
        DetailHeader(title: String(inAppLanguage: title), opensSection: true) { EmptyView() }
            .padding(.bottom, 4)
        #endif
    }
}

extension View {
    /// The title of a tab's first screen. A Mac's toolbar has it only while the screen's `PageTitle` is out of view.
    func pageTitle(_ title: LocalizedStringResource) -> some View {
        #if os(macOS)
        detailTitle(String(inAppLanguage: title))
        #else
        navigationTitle(inAppLanguage: title)
        #endif
    }

    /// The button style of a link to the rest of what a screen has some of, and of one that opens a website.
    @ViewBuilder func pillButton() -> some View {
        #if os(macOS)
        buttonStyle(PillButtonStyle())
        #else
        buttonStyle(.bordered)
            .buttonBorderShape(.capsule)
        #endif
    }

    /// A link to the rest of a list, which is a row of it, but on a Mac, where the rows are cards, a button under them.
    @ViewBuilder func moreLink() -> some View {
        #if os(macOS)
        pillButton()
            .padding(.top, 4)
        #else
        self
        #endif
    }

    /// The ground behind a panel of a screen, such as a total in the stats. On a Mac it's a card with the website's pink
    /// light on it, which reaches `glowRadius` from a corner, or from `glowCenter`.
    @ViewBuilder func panel(
        _ fill: some ShapeStyle, cornerRadius: CGFloat, glowCenter: UnitPoint = .topTrailing, glowRadius: CGFloat = 150
    ) -> some View {
        #if os(macOS)
        background(CardGlow(center: glowCenter, radius: glowRadius))
            .card(cornerRadius: cornerRadius)
        #else
        background(fill, in: .rect(cornerRadius: cornerRadius))
        #endif
    }

    /// What a screen is drawn on, whether or not it has loaded. On a Mac it's the website's page, which its cards stand out
    /// from.
    @ViewBuilder func pageGround() -> some View {
        #if os(macOS)
        background(PageColor(), ignoresSafeAreaEdges: .all)
            .overlay(alignment: .top) { ToolbarFade() }
            // It would end in a line, with what scrolls under it showing through behind the title.
            .toolbarBackgroundVisibility(.hidden, for: .windowToolbar)
        #else
        self
        #endif
    }

    #if os(macOS)
    /// What's on a page: in the middle of a wide window, with the website's margins around it, in the app's own type. A
    /// page of reading is narrower, at `width`, and starts where the others do.
    func macPage(width: CGFloat = MacPage.width) -> some View {
        font(.app(.body))
            .frame(maxWidth: width, alignment: .leading)
            .frame(maxWidth: MacPage.width, alignment: .leading)
            .padding(.horizontal, MacPage.margin)
            .padding(.top, 20)
            .padding(.bottom, 40)
            .frame(maxWidth: .infinity)
    }
    #endif

    #if !os(tvOS) && !os(watchOS)
    /// A small button that stands on the page, such as a cuisine: gray, or on a Mac, a card.
    @ViewBuilder func chip() -> some View {
        #if os(macOS)
        padding(.horizontal, 12)
            .frame(minHeight: 34)
            .modifier(ChipCard())
        #else
        padding(.horizontal, 14)
            .frame(minHeight: 44)
            .background(.fill.quaternary, in: .capsule)
            .contentShape(.capsule)
        #endif
    }
    #endif
}

#if os(macOS)
/// What's behind a Mac's toolbar: the page, which what scrolls under it fades into.
private struct ToolbarFade: View {
    /// How far under the toolbar it reaches, which is no further than the room a page has above its title.
    private let reach: CGFloat = 20

    var body: some View {
        GeometryReader { geometry in
            let toolbar = geometry.safeAreaInsets.top
            Rectangle()
                .fill(PageColor())
                .mask {
                    LinearGradient(
                        stops: [.init(color: .black, location: toolbar / (toolbar + reach)), .init(color: .clear, location: 1)],
                        startPoint: .top, endPoint: .bottom)
                }
                .frame(height: toolbar + reach)
                .offset(y: -toolbar)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
#endif
