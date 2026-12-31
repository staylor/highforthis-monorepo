import MapKit
import SwiftUI

#if !os(tvOS)
/// A map of the places, which can be moved. Pins that would overlap are one with how many there are, and tapping it goes
/// closer. To VoiceOver it's only its label, as the list under it has the same places.
struct PlacesMap: View {
    let places: [PlaceSummary]
    /// How tall the screen is. The map leaves enough of it to scroll the list by.
    let screenHeight: CGFloat
    let open: ([PlaceSummary]) -> Void

    var body: some View {
        if screenHeight > 0, places.contains(where: { $0.coordinate != nil }) {
            GeometryReader { geometry in
                if geometry.size.width > 0, geometry.size.height > 0 {
                    PinnedMap(places: places, size: geometry.size, open: open)
                }
            }
            .accessibilityHidden(true)
            .frame(height: max(180, min(screenHeight * 0.45, 400)))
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
    let open: ([PlaceSummary]) -> Void
    @State private var position: MapCameraPosition
    @State private var scale: Double
    @State private var pins: [PlacePin] = []

    init(places: [PlaceSummary], size: CGSize, open: @escaping ([PlaceSummary]) -> Void) {
        self.places = places
        self.size = size
        self.open = open
        let rect = Self.opening(places, size)
        _position = State(initialValue: rect.map { .rect($0) } ?? .automatic)
        _scale = State(initialValue: PlacesMapLayout.step((rect?.width ?? 0) / size.width))
    }

    private static func opening(_ places: [PlaceSummary], _ size: CGSize) -> MKMapRect? {
        PlacesMapLayout.rect(showing: PlacesMapLayout.busiest(places.compactMap(\.coordinate)), in: size)
    }

    var body: some View {
        Map(position: $position, interactionModes: [.pan, .zoom]) {
            ForEach(pins) { pin in
                Annotation(pin.places.count == 1 ? pin.places[0].title : "", coordinate: pin.coordinate, anchor: .center) {
                    Button {
                        choose(pin)
                    } label: {
                        PinMark(count: pin.places.count)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .mapStyle(.standard(emphasis: .muted, pointsOfInterest: .excludingAll))
        .onMapCameraChange(frequency: .continuous) { context in
            let step = PlacesMapLayout.step(context.rect.width / size.width)
            if step != scale { scale = step }
        }
        .onChange(of: places, initial: true) {
            pins = PlacesMapLayout.pins(places, scale: scale)
        }
        .onChange(of: scale) {
            pins = PlacesMapLayout.pins(places, scale: scale)
        }
        .onChange(of: places.map(\.id)) {
            if let rect = Self.opening(places, size) {
                scale = PlacesMapLayout.step(rect.width / size.width)
                withAnimation { position = .rect(rect) }
            }
        }
    }

    private func choose(_ pin: PlacePin) {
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

    private var side: CGFloat { count == 1 ? 22 : count < 10 ? 30 : count < 50 ? 38 : 46 }

    var body: some View {
        Circle()
            .fill(Color(red: 194 / 255, green: 0, blue: 112 / 255))
            .stroke(.white, lineWidth: 2)
            .frame(width: side, height: side)
            .overlay {
                if count > 1 {
                    Text(count, format: .number.locale(AppLanguage.locale))
                        .font(.system(size: 13, weight: .bold))
                        .foregroundStyle(.white)
                }
            }
            .frame(minWidth: 44, minHeight: 44)
            .contentShape(.circle)
    }
}
#endif
