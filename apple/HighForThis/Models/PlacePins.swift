import MapKit

/// A pin on the map of the places: one place, or several whose pins would overlap.
nonisolated struct PlacePin: Identifiable, Equatable {
    let places: [PlaceSummary]
    let coordinate: CLLocationCoordinate2D

    var id: String { "\(places[0].id)-\(places.count)" }

    static func == (first: PlacePin, second: PlacePin) -> Bool { first.places == second.places }
}

/// Where the map of the places opens, as the website's does (shared/src/areas.ts), and which pins become one. SwiftUI's
/// map doesn't group its own. A scale here is how many of MapKit's map points there are to a point on the screen.
nonisolated enum PlacesMapLayout {
    /// How much is in view at first, in meters each way: a city, not all around it.
    private static let inView: CLLocationDistance = 25_000
    /// The closest the map opens, which is a zoom of 13 on the website's.
    static let closestOpening: Double = 64
    /// Where places whose pins still overlap are too close together for a tap on them to take apart.
    static let closest: Double = 4
    /// Pins with less than this between their middles become one.
    static let pinSpacing: Double = 44
    /// Room around the middles of the pins: at the sides for half of a place's name, and below for a name and the map's
    /// legal link.
    private static let sideMargin: Double = 44
    private static let topMargin: Double = 40
    private static let bottomMargin: Double = 56

    /// The places around the one with the most others near it. A single place far from the rest would otherwise have
    /// the map so far out that all the others are one pin.
    static func busiest(_ coordinates: [CLLocationCoordinate2D]) -> [CLLocationCoordinate2D] {
        let points = coordinates.map(MKMapPoint.init)
        var busiest: [Int] = []
        for point in points {
            let near = points.indices.filter { point.distance(to: points[$0]) <= inView }
            if near.count > busiest.count { busiest = near }
        }
        return busiest.map { coordinates[$0] }
    }

    /// A map that can't be panned must include even a lone place far from the others.
    static func opening(_ places: [PlaceSummary], in size: CGSize, movable: Bool) -> MKMapRect? {
        let coordinates = places.compactMap(\.coordinate)
        return rect(showing: movable ? busiest(coordinates) : coordinates, in: size, marginScale: CGFloat.readable(1))
    }

    /// The part of the world that has all of the coordinates in a map of this size, no closer than `closest`.
    static func rect(
        showing coordinates: [CLLocationCoordinate2D], in size: CGSize, closest: Double = closestOpening, marginScale: Double = 1
    ) -> MKMapRect? {
        guard !coordinates.isEmpty, size.width > 0, size.height > 0 else { return nil }
        let bounds = coordinates.map { MKMapRect(origin: MKMapPoint($0), size: MKMapSize()) }.reduce(MKMapRect.null) { $0.union($1) }
        let side = sideMargin * marginScale
        let top = topMargin * marginScale
        let bottom = bottomMargin * marginScale
        let scale = max(
            closest,
            bounds.width / max(1, size.width - side * 2),
            bounds.height / max(1, size.height - top - bottom)
        )
        let lower = (bottom - top) / 2 * scale
        return MKMapRect(
            x: bounds.midX - size.width * scale / 2, y: bounds.midY + lower - size.height * scale / 2,
            width: size.width * scale, height: size.height * scale)
    }

    /// The scale to group pins at. It goes in steps, so pins don't regroup at every movement of a pinch, and each step
    /// is no closer than the map, so pins group a little early rather than late.
    static func step(_ scale: Double) -> Double {
        guard scale > 0, scale.isFinite else { return closestOpening }
        return pow(2, (log2(scale) * 2 - 0.01).rounded(.up) / 2)
    }

    static func pins(_ places: [PlaceSummary], scale: Double, spacing: Double = pinSpacing) -> [PlacePin] {
        var rest = places.compactMap { place in place.coordinate.map { (place: place, point: MKMapPoint($0)) } }
        var pins: [PlacePin] = []
        while let first = rest.first {
            let reach = spacing * scale
            let near = { (point: MKMapPoint) in hypot(point.x - first.point.x, point.y - first.point.y) < reach }
            let group = rest.filter { near($0.point) }
            rest.removeAll { near($0.point) }
            let middle = MKMapPoint(
                x: group.map(\.point.x).reduce(0, +) / Double(group.count), y: group.map(\.point.y).reduce(0, +) / Double(group.count))
            pins.append(PlacePin(places: group.map(\.place), coordinate: middle.coordinate))
        }
        return pins
    }

    /// Where a tap on a group goes: to its places, and always at least twice as close. Those at the same spot, or next
    /// door, are one pin however close the map comes, so there's nowhere to go.
    static func rect(openingUp pin: PlacePin, in size: CGSize, scale: Double) -> MKMapRect? {
        guard pins(pin.places, scale: closest).count > 1 else { return nil }
        let coordinates = pin.places.compactMap(\.coordinate)
        guard let fitting = rect(showing: coordinates, in: size, closest: closest / 2) else { return nil }
        let width = size.width * scale / 2
        guard fitting.width > width else { return fitting }
        let height = size.height * scale / 2
        return MKMapRect(x: fitting.midX - width / 2, y: fitting.midY - height / 2, width: width, height: height)
    }
}
