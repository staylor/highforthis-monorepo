import Foundation
import HighForThisAPI
import MapKit

/// The restaurants and bars, or one of the two, as the website's pages have them.
nonisolated enum PlaceKind: String, CaseIterable, Hashable, Sendable {
    case all, eats, drinks
}

/// A cuisine or a neighborhood.
nonisolated struct PlaceTerm: Hashable, Sendable {
    let slug: String
    let name: String
}

/// What the places can be narrowed by.
nonisolated enum PlaceTermKind: String, CaseIterable, Hashable, Sendable {
    case cuisine, neighborhood
}

nonisolated struct PlaceTermCount: Hashable, Sendable {
    let term: PlaceTerm
    let count: Int
}

/// A restaurant or a bar we like. Everything but its name can be missing.
nonisolated struct PlaceSummary: FeedItem, Identifiable, Equatable {
    let id: String
    let slug: String
    let title: String
    let isBar: Bool
    var address: String?
    var hasStreetAddress = false
    var description: String?
    var website: URL?
    var latitude: Double?
    var longitude: Double?
    var cuisine: PlaceTerm?
    var neighborhood: PlaceTerm?

    var coordinate: CLLocationCoordinate2D? {
        guard let latitude, let longitude else { return nil }
        let coordinate = CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
        return CLLocationCoordinate2DIsValid(coordinate) ? coordinate : nil
    }

    /// The address on one line, with blank lines and outer spaces stripped.
    var singleLineAddress: String? {
        guard let address else { return nil }
        let singleLine = address.split(whereSeparator: \.isNewline)
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
            .joined(separator: ", ")
        return singleLine.isEmpty ? nil : singleLine
    }

    /// The place in Maps, or nil when nothing says where it is.
    var mapsURL: URL? {
        var items = [URLQueryItem(name: "q", value: title)]
        if let coordinate {
            items.append(URLQueryItem(name: "ll", value: "\(coordinate.latitude),\(coordinate.longitude)"))
        } else if let singleLineAddress {
            items = [URLQueryItem(name: "q", value: "\(title), \(singleLineAddress)")]
        } else {
            return nil
        }
        return URL(string: "https://maps.apple.com/")?.appending(queryItems: items)
    }

    /// The formatted address can contain just the city or postal code. Only a street or a pin is a destination.
    var directionsURL: URL? {
        if hasStreetAddress, let address, let url = URL.directions(to: address) { return url }
        return coordinate.flatMap { URL.directions(to: "\($0.latitude),\($0.longitude)") }
    }

    func term(_ kind: PlaceTermKind) -> PlaceTerm? {
        switch kind {
        case .cuisine: cuisine
        case .neighborhood: neighborhood
        }
    }

    /// The remote scrolls from one focus target to the next. Keep even a single long paragraph
    /// in short passages that fit comfortably on screen, breaking at spaces where possible.
    var descriptionBlocks: [Substring] {
        guard let description else { return [] }
        var blocks: [Substring] = []
        for line in description.split(whereSeparator: \.isNewline) {
            guard let first = line.firstIndex(where: { !$0.isWhitespace }),
                let last = line.lastIndex(where: { !$0.isWhitespace })
            else { continue }
            var rest = line[first...last]
            while let end = rest.index(rest.startIndex, offsetBy: 320, limitedBy: rest.endIndex), end < rest.endIndex {
                let cut = rest[...end].lastIndex(where: \.isWhitespace) ?? end
                blocks.append(rest[..<cut])
                rest = rest[cut...].drop(while: \.isWhitespace)
            }
            if !rest.isEmpty { blocks.append(rest) }
        }
        return blocks
    }
}

nonisolated extension PlaceSummary {
    /// The emoji for what it serves: a drink for a bar, a dish for a restaurant's cuisine, or a plate for a cuisine
    /// that has none here, as one newly added in the admin.
    var emoji: String {
        if isBar { return "🍸" }
        return switch cuisine?.slug {
        case "african", "hungarian", "irish", "korean": "🍲"
        case "american", "chicken", "fried-chicken", "soul-food", "southern", "wings": "🍗"
        case "argentinian", "brazilian", "steakhouse": "🥩"
        case "asian", "asian-fusion", "pan-asian": "🥢"
        case "austrian", "german": "🥨"
        case "bagels": "🥯"
        case "bakery": "🍞"
        case "bangladeshi", "indian", "nepalese", "pakistani", "sri-lankan": "🍛"
        case "barbecue", "bbq": "🍖"
        case "breakfast", "brunch", "diner": "🥞"
        case "british", "fish-and-chips", "peruvian", "portuguese", "scandinavian": "🐟"
        case "burgers": "🍔"
        case "cafe", "coffee": "☕"
        case "cajun", "creole": "🦐"
        case "cantonese", "chinese", "sichuan", "szechuan", "taiwanese": "🥡"
        case "caribbean", "jamaican", "trinidadian": "🥥"
        case "colombian", "ethiopian", "salvadoran", "venezuelan": "🫓"
        case "cuban", "deli", "delicatessen", "sandwiches": "🥪"
        case "dessert", "desserts": "🍰"
        case "dim-sum", "dumplings", "georgian", "polish", "russian", "tibetan", "ukrainian": "🥟"
        case "dominican", "filipino", "hawaiian", "indonesian", "poke", "puerto-rican": "🍚"
        case "donuts", "doughnuts": "🍩"
        case "egyptian", "falafel", "israeli", "lebanese", "middle-eastern", "palestinian", "syrian", "yemeni": "🧆"
        case "french": "🥐"
        case "greek", "gyros", "halal", "kebab", "persian", "turkish": "🥙"
        case "hot-dogs": "🌭"
        case "ice-cream": "🍦"
        case "italian", "pasta": "🍝"
        case "japanese", "sushi": "🍣"
        case "latin", "latin-american": "🫔"
        case "malaysian", "noodles", "ramen", "singaporean", "thai", "vietnamese": "🍜"
        case "mediterranean": "🫒"
        case "mexican", "tacos", "tex-mex": "🌮"
        case "moroccan", "spanish", "tapas": "🥘"
        case "pizza": "🍕"
        case "salad", "salads", "vegan", "vegetarian": "🥗"
        case "seafood": "🦞"
        default: "🍽️"
        }
    }

    init(_ place: PlacesQuery.Data.Establishments.Edge.Node) {
        self.init(
            id: place.id,
            slug: place.slug,
            title: place.title,
            isBar: place.type == .bar,
            address: place.address?.trimmedOrNil,
            hasStreetAddress: place.streetAddress?.trimmedOrNil != nil,
            description: place.description?.trimmedOrNil,
            website: place.website.flatMap(URL.webURL),
            latitude: place.coordinates?.latitude,
            longitude: place.coordinates?.longitude,
            cuisine: place.cuisine.map { PlaceTerm(slug: $0.slug, name: $0.name) },
            neighborhood: place.neighborhood.map { PlaceTerm(slug: $0.slug, name: $0.name) }
        )
    }
}

nonisolated extension String {
    fileprivate var trimmedOrNil: String? {
        let trimmed = trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }
}

/// The slugs of the cuisine and the neighborhood that a list is narrowed to.
nonisolated struct PlaceFilters: Hashable, Sendable {
    var cuisine: String?
    var neighborhood: String?

    var isEmpty: Bool { cuisine == nil && neighborhood == nil }

    subscript(kind: PlaceTermKind) -> String? {
        get {
            switch kind {
            case .cuisine: cuisine
            case .neighborhood: neighborhood
            }
        }
        set {
            switch kind {
            case .cuisine: cuisine = newValue
            case .neighborhood: neighborhood = newValue
            }
        }
    }

    func with(_ kind: PlaceTermKind, _ slug: String?) -> PlaceFilters {
        var filters = self
        filters[kind] = slug
        return filters
    }

    /// Without the ones that none of the places has, which a link can name.
    func known(in places: [PlaceSummary]) -> PlaceFilters {
        PlaceTermKind.allCases.reduce(self) { filters, kind in
            places.contains { $0.term(kind)?.slug == filters[kind] } ? filters : filters.with(kind, nil)
        }
    }
}

/// The places of one neighborhood, or those without one.
nonisolated struct PlaceGroup: Identifiable, Equatable {
    let neighborhood: PlaceTerm?
    let places: [PlaceSummary]

    var id: String { neighborhood?.slug ?? "" }
}

nonisolated extension [PlaceSummary] {
    func ofKind(_ kind: PlaceKind) -> [PlaceSummary] {
        switch kind {
        case .all: self
        case .eats: filter { !$0.isBar }
        case .drinks: filter(\.isBar)
        }
    }

    func matching(_ filters: PlaceFilters) -> [PlaceSummary] {
        filter { place in
            PlaceTermKind.allCases.allSatisfy { filters[$0] == nil || place.term($0)?.slug == filters[$0] }
        }
    }

    /// The cuisines or the neighborhoods to browse by, those with the most places first.
    func termCounts(_ kind: PlaceTermKind, locale: Locale) -> [PlaceTermCount] {
        Dictionary(grouping: compactMap { $0.term(kind) }, by: \.slug).values
            .map { PlaceTermCount(term: $0[0], count: $0.count) }
            .sorted { $0.count == $1.count ? $0.term.isBefore($1.term, in: locale) : $0.count > $1.count }
    }

    /// What there is to pick in a menu, by name: only what the other menu leaves, and what's picked now.
    func choices(_ kind: PlaceTermKind, _ filters: PlaceFilters, locale: Locale) -> [PlaceTerm] {
        let picked = first { $0.term(kind) != nil && $0.term(kind)?.slug == filters[kind] }?.term(kind)
        let left = matching(filters.with(kind, nil)).compactMap { $0.term(kind) } + [picked].compactMap(\.self)
        return Dictionary(left.map { ($0.slug, $0) }) { first, _ in first }.values.sorted { $0.isBefore($1, in: locale) }
    }

    /// Every place by its neighborhood, in the order of their names. Those without one are last.
    func byNeighborhood(locale: Locale) -> [PlaceGroup] {
        Dictionary(grouping: self) { $0.neighborhood?.slug }.values
            .map { PlaceGroup(neighborhood: $0[0].neighborhood, places: $0) }
            .sorted { first, second in
                guard let neighborhood = first.neighborhood else { return false }
                return second.neighborhood.map { neighborhood.isBefore($0, in: locale) } ?? true
            }
    }
}

/// The neighborhoods and the cuisines that a car's list has room for.
nonisolated struct CarPlaceTerms: Equatable {
    let neighborhoods: [PlaceTermCount]
    let cuisines: [PlaceTermCount]
}

nonisolated extension [PlaceSummary] {
    /// What to browse the places by in a car, in no more than `limit` rows. A car shows only so many, so those with the
    /// most places come first, and the neighborhoods before the cuisines, since a driver is going somewhere.
    func carTerms(limit: Int, locale: Locale) -> CarPlaceTerms {
        let neighborhoods = termCounts(.neighborhood, locale: locale).prefix(Swift.max(0, limit))
        let cuisines = termCounts(.cuisine, locale: locale).prefix(Swift.max(0, limit - neighborhoods.count))
        return CarPlaceTerms(neighborhoods: [PlaceTermCount](neighborhoods), cuisines: [PlaceTermCount](cuisines))
    }

    /// The places from `start` on that fit in `limit` rows, one of which goes to a button for the rest when they don't
    /// all fit, and where the rest start.
    func carPage(from start: Int, limit: Int) -> (places: [PlaceSummary], next: Int?) {
        let rest = dropFirst(start)
        guard rest.count > limit else { return (Array(rest), nil) }
        let places = rest.prefix(Swift.max(1, limit - 1))
        return (Array(places), start + places.count)
    }
}

/// Packs sections of rows within a car's section limit so trailing rows (such as "View All" and "Try Again") are
/// never trimmed off the end.
nonisolated func carSections<Item>(
    _ sections: [(header: String?, items: [Item])], trailing: [Item], maxSections: Int
) -> [(header: String?, items: [Item])] {
    let nonEmpty = sections.filter { !$0.items.isEmpty }
    let trailingCount = trailing.isEmpty ? 0 : 1
    if nonEmpty.count + trailingCount <= maxSections {
        return nonEmpty + (trailing.isEmpty ? [] : [(header: nil, items: trailing)])
    }
    let combined = nonEmpty.flatMap(\.items)
    if maxSections >= 2, !combined.isEmpty, !trailing.isEmpty {
        return [(header: nil, items: combined), (header: nil, items: trailing)]
    }
    let all = combined + trailing
    return all.isEmpty ? [] : [(header: nil, items: all)]
}

extension PlaceSummary {
    /// What it is, and where: "Restaurant · Pizza · Williamsburg". A list of places that have a term in common leaves
    /// that out.
    func about(leavingOut shared: PlaceTermKind? = nil) -> String {
        let terms = PlaceTermKind.allCases.filter { $0 != shared }.compactMap { term($0)?.name }
        return ([String(inAppLanguage: isBar ? .bar : .restaurant)] + terms).joined(separator: " · ")
    }
}

nonisolated extension PlaceTerm {
    fileprivate func isBefore(_ other: PlaceTerm, in locale: Locale) -> Bool {
        // Let the locale decide which accents distinguish letters, such as N and Ñ in Spanish.
        let order = name.compare(other.name, options: .caseInsensitive, locale: locale)
        return order == .orderedSame ? slug < other.slug : order == .orderedAscending
    }
}
