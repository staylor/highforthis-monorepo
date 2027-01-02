#if os(macOS)
import SwiftUI

/// What a Mac's screens are drawn on, and the cards on them: the website's page and card colors.
enum MacPage {
    /// The most of a wide window that a screen's cards fill, as wide as the website's pages are.
    static let width: CGFloat = 1160
    /// The room on either side of them.
    static let margin: CGFloat = 32
    /// The room between two cards.
    static let gap: CGFloat = 12
}

/// The page under a screen's cards.
nonisolated struct PageColor: ShapeStyle {
    func resolve(in environment: EnvironmentValues) -> Color {
        Color(white: environment.colorScheme == .dark ? 0.055 : 0.98)
    }
}

/// The pink light that the website shines on a card from a corner or from its top.
nonisolated struct CardGlow: ShapeStyle {
    var center: UnitPoint = .topTrailing
    var radius: CGFloat = 150

    func resolve(in environment: EnvironmentValues) -> RadialGradient {
        RadialGradient(colors: [.sitePink.opacity(0.14), .sitePink.opacity(0)], center: center, startRadius: 0, endRadius: radius)
    }
}

/// A card on the page.
nonisolated struct CardColor: ShapeStyle {
    func resolve(in environment: EnvironmentValues) -> Color {
        Color(white: environment.colorScheme == .dark ? 0.115 : 1)
    }
}

/// A card's edge, which is easier to see for a reader who has asked for more contrast.
nonisolated struct CardEdge: ShapeStyle {
    func resolve(in environment: EnvironmentValues) -> Color {
        let isIncreased = environment.colorSchemeContrast == .increased
        return environment.colorScheme == .dark ? .white.opacity(isIncreased ? 0.5 : 0.08) : .black.opacity(isIncreased ? 0.5 : 0.07)
    }
}

extension EnvironmentValues {
    /// Whether the pointer is over the card that this is on, which turns the card's title pink, as the website's do.
    @Entry var isOnHoveredCard = false
}

extension View {
    /// Draws this on a card. One that's a link or a button lifts off the page while the pointer is over it.
    func card(cornerRadius: CGFloat = 12, isLifted: Bool = false) -> some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius)
        return
            background(CardColor(), in: shape)
            .clipShape(shape)
            .overlay { shape.strokeBorder(CardEdge()) }
            .background {
                // Of the card's shape alone, as a shadow of the card would be drawn under its words as well.
                shape
                    .fill(CardColor())
                    .shadow(color: .black.opacity(isLifted ? 0.14 : 0.06), radius: isLifted ? 9 : 1.5, y: isLifted ? 5 : 1)
            }
    }
}

/// A link or a button that's a card of its own, such as a show's in a list of shows.
struct CardButtonStyle: ButtonStyle {
    /// The room around what's on the card. A card that opens with a picture has none, so that it runs to the edges.
    var padding: CGFloat = 14
    var cornerRadius: CGFloat = 12

    func makeBody(configuration: Configuration) -> some View {
        HoverCard(isPressed: configuration.isPressed, cornerRadius: cornerRadius) {
            configuration.label
                .padding(padding)
                // As tall as the other cards in its row
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }
}

private struct HoverCard<Content: View>: View {
    let isPressed: Bool
    let cornerRadius: CGFloat
    @ViewBuilder let content: Content
    @State private var isHovered = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius)
        content
            .environment(\.isOnHoveredCard, isHovered)
            .card(cornerRadius: cornerRadius, isLifted: isHovered && !isPressed)
            .opacity(isPressed ? 0.8 : 1)
            .offset(y: isHovered && !isPressed && !reduceMotion ? -2 : 0)
            // Where the card was before it lifted, so the pointer at its lower edge doesn't drop it and lift it again.
            .contentShape([.interaction, .focusEffect], shape)
            .onHover { isHovered = $0 }
            .pointerStyle(.link)
            .animation(.smooth(duration: 0.2), value: isHovered)
    }
}

/// A button in the accent color, as iPhone and iPad tint a bordered one. A Mac draws its own in gray whatever its tint.
struct PillButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        Pill(isPressed: configuration.isPressed) { configuration.label }
    }

    private struct Pill<Label: View>: View {
        let isPressed: Bool
        @ViewBuilder let label: Label
        @State private var isHovered = false
        @Environment(\.isEnabled) private var isEnabled

        var body: some View {
            label
                .font(.app(.subheadline).weight(.semibold))
                .foregroundStyle(.accentText)
                .padding(.horizontal, 16)
                .frame(minHeight: 32)
                .background(Color.accentColor.opacity(isPressed ? 0.26 : isHovered ? 0.18 : 0.1), in: .capsule)
                .contentShape([.interaction, .focusEffect], .capsule)
                .opacity(isEnabled ? 1 : 0.5)
                .onHover { isHovered = $0 }
                .pointerStyle(.link)
                .animation(.smooth(duration: 0.15), value: isHovered)
        }
    }
}

/// A small card to press, such as a cuisine or a menu that filters a list.
struct ChipCard: ViewModifier {
    @State private var isHovered = false

    func body(content: Content) -> some View {
        content
            .background(Color.accentColor.opacity(isHovered ? 0.1 : 0), in: .rect(cornerRadius: 9))
            .card(cornerRadius: 9)
            .contentShape([.interaction, .focusEffect], RoundedRectangle(cornerRadius: 9))
            .onHover { isHovered = $0 }
            .pointerStyle(.link)
            .animation(.smooth(duration: 0.15), value: isHovered)
    }
}

/// A name to press among others, such as an artist's on the stats' poster, which turns pink under the pointer.
struct TextLinkStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        HoverText(isPressed: configuration.isPressed) { configuration.label }
    }

    private struct HoverText<Label: View>: View {
        let isPressed: Bool
        @ViewBuilder let label: Label
        @State private var isHovered = false

        var body: some View {
            label
                .foregroundStyle(isHovered ? AnyShapeStyle(.accentText) : AnyShapeStyle(.primary))
                .opacity(isPressed ? 0.7 : 1)
                .onHover { isHovered = $0 }
                .pointerStyle(.link)
        }
    }
}

/// A round button of the player's: Play in the website's pink, and the others smaller beside it.
struct RoundButtonStyle: ButtonStyle {
    var isProminent = false

    func makeBody(configuration: Configuration) -> some View {
        RoundButton(isProminent: isProminent, isPressed: configuration.isPressed) { configuration.label }
    }

    private struct RoundButton<Label: View>: View {
        let isProminent: Bool
        let isPressed: Bool
        @ViewBuilder let label: Label
        @State private var isHovered = false
        @Environment(\.isEnabled) private var isEnabled

        private var size: CGFloat { isProminent ? 56 : 42 }

        var body: some View {
            label
                .labelStyle(.iconOnly)
                .font(.system(size: isProminent ? 22 : 17, weight: .semibold))
                .contentTransition(.symbolEffect(.replace))
                .foregroundStyle(isProminent ? Color.white : .primary)
                .frame(width: size, height: size)
                .background {
                    if isProminent {
                        Circle()
                            .fill(Color.sitePink.gradient)
                            .shadow(color: .sitePink.opacity(isHovered ? 0.45 : 0.3), radius: 8, y: 4)
                    } else {
                        Circle().fill(Color.primary.opacity(isHovered ? 0.12 : 0.06))
                    }
                }
                .scaleEffect(isPressed ? 0.95 : 1)
                .opacity(isEnabled ? 1 : 0.4)
                .contentShape([.interaction, .focusEffect], .circle)
                .onHover { isHovered = $0 }
                .pointerStyle(.link)
                .animation(.smooth(duration: 0.15), value: isHovered)
        }
    }
}

/// A choice of a few, in one control, as the website's stats have theirs: a capsule, with the chosen one on pink.
struct ChoiceBar<Choice: Hashable>: View {
    let title: LocalizedStringResource
    let choices: [(value: Choice, name: LocalizedStringResource)]
    @Binding var selection: Choice
    @Namespace private var namespace
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 2) {
            ForEach(choices, id: \.value) { choice in
                let isChosen = choice.value == selection
                Button {
                    withAnimation(reduceMotion ? nil : .smooth(duration: 0.25)) { selection = choice.value }
                } label: {
                    Text(choice.name)
                        .font(.app(.subheadline).weight(.semibold))
                        .foregroundStyle(isChosen ? AnyShapeStyle(.white) : AnyShapeStyle(.secondaryText))
                        .padding(.horizontal, 18)
                        .frame(minHeight: 30)
                        .background {
                            if isChosen {
                                Capsule()
                                    .fill(Color.sitePink)
                                    .shadow(color: .sitePink.opacity(0.35), radius: 5, y: 3)
                                    .matchedGeometryEffect(id: "chosen", in: namespace)
                            }
                        }
                        .contentShape([.interaction, .focusEffect], .capsule)
                }
                .buttonStyle(.plain)
                .pointerStyle(.link)
            }
        }
        .padding(4)
        .background(Color.primary.opacity(0.06), in: .capsule)
        .overlay { Capsule().strokeBorder(CardEdge()) }
        .fixedSize()
        // To VoiceOver, and to Voice Control, it's the picker that it stands in for.
        .accessibilityRepresentation {
            Picker(title, selection: $selection) {
                ForEach(choices, id: \.value) { Text($0.name).tag($0.value) }
            }
            .pickerStyle(.segmented)
        }
    }
}
#endif
