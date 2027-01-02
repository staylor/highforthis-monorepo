import SwiftUI

/// The gray of a row's detail, a date's weekday and a heading's note. The system's own secondary gray is 4:1 against a
/// white list, which is under the 4.5:1 that small text needs. This one is at least 5.5:1, and darker still for a reader
/// who has asked for more contrast. tvOS and watchOS draw on dark screens, where the system's
/// is clear enough and follows the focused row's colors.
nonisolated struct SecondaryText: ShapeStyle {
    func resolve(in environment: EnvironmentValues) -> some ShapeStyle {
        #if os(tvOS) || os(watchOS)
        HierarchicalShapeStyle.secondary
        #else
        (environment.colorScheme == .dark ? Color.white : Color.black)
            .opacity(environment.colorSchemeContrast == .increased ? 0.8 : 0.6)
        #endif
    }
}

extension ShapeStyle where Self == SecondaryText {
    nonisolated static var secondaryText: SecondaryText { SecondaryText() }
}

/// The accent color for small words on a gray or tinted background. The accent color itself is 4.5:1 on white, which is
/// only just enough for small text, and so too little on anything darker: 3.7:1 on a picture's gray circle, and 3.3:1 on
/// a button's own tint of it. In dark mode, a sheet's raised background also brings a tinted button too close to its text.
nonisolated struct AccentText: ShapeStyle {
    func resolve(in environment: EnvironmentValues) -> Color {
        let increased = environment.colorSchemeContrast == .increased
        #if os(macOS)
        // The Mac's dark accent is deep enough for white sidebar labels. Lighten it for text on dark cards.
        if environment.colorScheme == .dark {
            return .accentColor.mix(with: .white, by: increased ? 0.6 : 0.5, in: .device)
        }
        #endif
        return .accentColor.mix(
            with: environment.colorScheme == .dark ? .white : .black,
            by: increased ? 0.4 : 0.25,
            in: .device
        )
    }
}

extension ShapeStyle where Self == AccentText {
    nonisolated static var accentText: AccentText { AccentText() }
}

extension ShapeStyle where Self == AnyShapeStyle {
    /// A Mac's cards need their own text color. Elsewhere the list supplies the tint, including when focused.
    nonisolated static var rowAccent: AnyShapeStyle {
        #if os(macOS)
        AnyShapeStyle(.accentText)
        #else
        AnyShapeStyle(.tint)
        #endif
    }
}

extension Color {
    /// The website's pink, the same in light and dark, which keeps white words and symbols on it readable.
    nonisolated static let sitePink = Color(red: 229 / 255, green: 0, blue: 130 / 255)
}

extension View {
    func listRowSeparatorHidden() -> some View {
        #if os(tvOS) || os(watchOS)
        self
        #else
        listRowSeparator(.hidden)
        #endif
    }

    func selectableText() -> some View {
        #if os(tvOS) || os(watchOS)
        self
        #else
        textSelection(.enabled)
        #endif
    }

    /// A plain list on tvOS sets its rows close together, and draws the focused one as a platter the width of the
    /// list, so there each row has more room above and below it.
    func spacedListRow() -> some View {
        #if os(tvOS)
        listRowInsets(.vertical, 24)
        #else
        self
        #endif
    }

    #if os(tvOS)
    /// A section's first row, when focused, has a platter that would touch the section's header without room under it.
    func spacedSectionHeader() -> some View {
        padding(.bottom, 12)
    }
    #endif

    /// tvOS sets a row's icon right against its title, so there the rows' labels put some room between them.
    func rowLabelSpacing() -> some View {
        #if os(tvOS)
        labelStyle(SpacedLabelStyle())
        #else
        self
        #endif
    }

    /// The Siri Remote scrolls only by moving focus, so on tvOS each block of text a reader scrolls through takes focus.
    func focusableForReading() -> some View {
        #if os(tvOS)
        modifier(ReadingFocus())
        #else
        self
        #endif
    }

    /// On tvOS, moving toward any part of this view focuses the link in it, even one that isn't straight ahead.
    func focusSectionOnTV() -> some View {
        #if os(tvOS)
        focusSection()
        #else
        self
        #endif
    }
}

#if os(tvOS)
private struct SpacedLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 20) {
            configuration.icon
                .foregroundStyle(.tint)
            configuration.title
        }
    }
}

/// The highlight extends past the text, so focusable blocks stay aligned with their neighbors.
private struct ReadingFocus: ViewModifier {
    @FocusState private var isFocused: Bool

    func body(content: Content) -> some View {
        content
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 24)
            .padding(.vertical, 12)
            .background(.fill.tertiary.opacity(isFocused ? 1 : 0), in: .rect(cornerRadius: 20))
            .padding(.horizontal, -24)
            .padding(.vertical, -12)
            .accessibilityElement(children: .combine)
            .focusable()
            .focused($isFocused)
            .focusEffectDisabled()
            .animation(.smooth(duration: 0.2), value: isFocused)
    }
}
#endif

nonisolated extension CGFloat {
    /// A column width in points. tvOS body text is 29 points to iOS's 17, so its columns are that much wider.
    static func readable(_ points: CGFloat) -> CGFloat {
        #if os(tvOS)
        points * 29 / 17
        #else
        points
        #endif
    }

    /// The space around links outside a `List`, which has its own room for them. tvOS draws the focused one on a platter
    /// that reaches 19 points above and below it and 34 to either side, so there it needs more, to stay off its neighbors.
    static func aroundLinks(_ points: CGFloat, onTV tvPoints: CGFloat) -> CGFloat {
        #if os(tvOS)
        tvPoints
        #else
        points
        #endif
    }
}

/// tvOS has no web browser, so links to websites are left out there.
struct WebLink<Label: View>: View {
    let destination: URL
    @ViewBuilder let label: Label

    var body: some View {
        #if !os(tvOS) && !os(watchOS)
        Link(destination: destination) { label }
        #endif
    }
}
