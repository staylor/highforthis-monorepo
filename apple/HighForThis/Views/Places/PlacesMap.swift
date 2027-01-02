import MapKit
import SwiftUI

/// A map of the places, which can be moved. Pins that would overlap are one with how many there are, and tapping it goes
/// closer. On Apple TV, whose remote would have to step through the pins, it only shows where the places are. To
/// VoiceOver it's only its label, as the list with it has the same places.
struct PlacesMap: View {
    let places: [PlaceSummary]
    /// How tall the screen is. The map leaves enough of it to scroll the list by.
    let screenHeight: CGFloat
    #if !os(tvOS)
    let open: ([PlaceSummary]) -> Void
    #endif

    private var height: CGFloat? {
        #if os(tvOS)
        // It's beside the list rather than over it.
        nil
        #else
        max(180, min(screenHeight * 0.45, 400))
        #endif
    }

    var body: some View {
        if screenHeight > 0, places.contains(where: { $0.coordinate != nil }) {
            GeometryReader { geometry in
                if geometry.size.width > 0, geometry.size.height > 0 {
                    #if os(tvOS)
                    PinnedMap(places: places, size: geometry.size)
                        .allowsHitTesting(false)
                    #else
                    PinnedMap(places: places, size: geometry.size, open: open)
                    #endif
                }
            }
            .accessibilityHidden(true)
            .frame(height: height)
            .clipShape(.rect(cornerRadius: 16))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(.placesMap)
            .accessibilityIdentifier("places-map")
        }
    }
}

private struct PinnedMap: View {
    let places: [PlaceSummary]
    let size: CGSize
    let open: (([PlaceSummary]) -> Void)?
    private let opening: MapCameraPosition
    @State private var position: MapCameraPosition
    @State private var scale: Double
    @State private var pins: [PlacePin] = []

    init(places: [PlaceSummary], size: CGSize, open: (([PlaceSummary]) -> Void)? = nil) {
        self.places = places
        self.size = size
        self.open = open
        let rect = PlacesMapLayout.opening(places, in: size, movable: open != nil)
        opening = rect.map { .rect($0) } ?? .automatic
        _position = State(initialValue: opening)
        _scale = State(initialValue: PlacesMapLayout.step((rect?.width ?? 0) / size.width))
    }

    var body: some View {
        // A fixed map follows the current coordinates, even if the IDs didn't change.
        Map(position: open == nil ? .constant(opening) : $position, interactionModes: open == nil ? [] : [.pan, .zoom]) {
            ForEach(pins) { pin in
                Annotation(pin.places.count == 1 ? pin.places[0].title : "", coordinate: pin.coordinate, anchor: .center) {
                    if let open {
                        Button {
                            choose(pin, open: open)
                        } label: {
                            PinMark(count: pin.places.count)
                        }
                        .buttonStyle(.plain)
                    } else {
                        PinMark(count: pin.places.count)
                    }
                }
            }
        }
        .mapStyle(.standard(emphasis: .muted, pointsOfInterest: .excludingAll))
        #if os(macOS)
        // A mouse has no pinch to zoom with.
        .mapControls { MapZoomStepper() }
        #endif
        .onMapCameraChange(frequency: .continuous) { context in
            let step = PlacesMapLayout.step(context.rect.width / size.width)
            if step != scale { scale = step }
        }
        .onChange(of: places, initial: true) { groupPins() }
        .onChange(of: scale) { groupPins() }
        .onChange(of: places.map(\.id)) {
            if open != nil, let rect = opening.rect {
                scale = PlacesMapLayout.step(rect.width / size.width)
                withAnimation { position = .rect(rect) }
            }
        }
    }

    private func groupPins() {
        pins = PlacesMapLayout.pins(places, scale: scale, spacing: CGFloat.readable(PlacesMapLayout.pinSpacing))
    }

    private func choose(_ pin: PlacePin, open: ([PlaceSummary]) -> Void) {
        if let rect = PlacesMapLayout.rect(openingUp: pin, in: size, scale: scale) {
            withAnimation { position = .rect(rect) }
        } else {
            open(pin.places)
        }
    }
}

/// A pin in the website's pink, bigger the more places it stands for.
private struct PinMark: View {
    let count: Int

    private var side: CGFloat { .readable(count == 1 ? 22 : count < 10 ? 30 : count < 50 ? 38 : 46) }

    var body: some View {
        Circle()
            .fill(Color(red: 194 / 255, green: 0, blue: 112 / 255))
            .stroke(.white, lineWidth: 2)
            .frame(width: side, height: side)
            .overlay {
                if count > 1 {
                    Text(count, format: .number.locale(AppLanguage.locale))
                        .font(.system(size: .readable(13), weight: .bold))
                        .foregroundStyle(.white)
                }
            }
            .frame(minWidth: 44, minHeight: 44)
            .contentShape(.circle)
    }
}

#if os(tvOS)
/// The map of the places beside what lists them. The remote scrolls by moving focus, so over a list the map would be gone
/// at the first few rows, and here it stays in view.
struct BesidePlacesMap<Content: View>: View {
    let places: [PlaceSummary]
    /// The places that `places` were chosen from.
    let all: [PlaceSummary]
    @ViewBuilder let content: Content
    @State private var height: CGFloat = 0

    var body: some View {
        HStack(spacing: 60) {
            if all.contains(where: { $0.coordinate != nil }) {
                // The column stays when a choice leaves nothing on the map, so the list doesn't jump across the screen.
                ZStack { PlacesMap(places: places, screenHeight: height) }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            content
                // A focused row grows a little past the column's edge.
                .scrollClipDisabled()
                .frame(maxWidth: .infinity)
        }
        .onGeometryChange(for: CGFloat.self) {
            $0.size.height
        } action: {
            height = $0
        }
        // tvOS keeps room for an empty title bar while a map is on the screen, so the list would move up when the map goes.
        .toolbarVisibility(.hidden, for: .navigationBar)
        // From any of the tabs, down is into the list, though it's only under the right-hand ones.
        .focusSection()
    }
}
#endif
