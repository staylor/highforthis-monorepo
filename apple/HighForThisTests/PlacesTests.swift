import ApolloTestSupport
import Foundation
import HighForThisAPI
import HighForThisAPITestMocks
import MapKit
import Testing

@testable import HighForThis

#if os(iOS) && canImport(CarPlay)
import CarPlay
#endif

struct PlacesTests {
    private nonisolated static func place(
        _ title: String, isBar: Bool = false, cuisine: String? = nil, neighborhood: String? = nil, at point: (Double, Double)? = nil
    ) -> PlaceSummary {
        PlaceSummary(
            id: title, slug: title.lowercased(), title: title, isBar: isBar, latitude: point?.0, longitude: point?.1,
            cuisine: cuisine.map { PlaceTerm(slug: $0.lowercased(), name: $0) },
            neighborhood: neighborhood.map { PlaceTerm(slug: $0.lowercased(), name: $0) })
    }

    private let places = [
        place("Ace", cuisine: "Pizza", neighborhood: "Williamsburg", at: (40.714, -73.957)),
        place("Bar", isBar: true, neighborhood: "Bushwick", at: (40.695, -73.92)),
        place("Cafe", cuisine: "Éthiopien", neighborhood: "Williamsburg"),
        place("Diner", cuisine: "French", at: (34.05, -118.24)),
        place("Eatery", cuisine: "Pizza", neighborhood: "Bushwick", at: (40.715, -73.958)),
        place("Forge", isBar: true),
    ]
    private let english = Locale(identifier: "en_US")

    @Test func `Eats are the restaurants and drinks the bars`() {
        #expect(places.ofKind(.all) == places)
        #expect(places.ofKind(.eats).map(\.title) == ["Ace", "Cafe", "Diner", "Eatery"])
        #expect(places.ofKind(.drinks).map(\.title) == ["Bar", "Forge"])
    }

    @Test func `Terms with the most places come first, then by name whatever the accents`() {
        let cuisines = places.termCounts(.cuisine, locale: Locale(identifier: "fr_FR"))
        #expect(cuisines.map(\.term.name) == ["Pizza", "Éthiopien", "French"])
        #expect(cuisines.map(\.count) == [2, 1, 1])
        #expect(places.ofKind(.drinks).termCounts(.cuisine, locale: english).isEmpty)
    }

    @Test(arguments: [("es-MX", ["Núñez", "Ñuble"]), ("en-US", ["Ñuble", "Núñez"])])
    func `Menus, tied counts and neighborhood groups follow the app language`(language: String, expected: [String]) {
        let locale = Locale(identifier: language)
        let places = [Self.place("A", neighborhood: "Ñuble"), Self.place("B", neighborhood: "Núñez")]
        #expect(places.choices(.neighborhood, PlaceFilters(), locale: locale).map(\.name) == expected)
        #expect(places.termCounts(.neighborhood, locale: locale).map(\.term.name) == expected)
        #expect(places.byNeighborhood(locale: locale).compactMap { $0.neighborhood?.name } == expected)
    }

    @Test func `A menu offers what the other one leaves, and what is picked`() {
        let bushwick = PlaceFilters(neighborhood: "bushwick")
        #expect(places.choices(.cuisine, bushwick, locale: english).map(\.slug) == ["pizza"])
        #expect(places.choices(.neighborhood, bushwick, locale: english).map(\.slug) == ["bushwick", "williamsburg"])
        let nothing = PlaceFilters(cuisine: "french", neighborhood: "bushwick")
        #expect(places.matching(nothing).isEmpty)
        #expect(places.choices(.cuisine, nothing, locale: english).map(\.slug) == ["french", "pizza"])
    }

    @Test func `Filters that no place has are forgotten`() {
        let filters = PlaceFilters(cuisine: "nope", neighborhood: "bushwick")
        #expect(filters.known(in: places) == PlaceFilters(neighborhood: "bushwick"))
        #expect(places.matching(filters.known(in: places)).map(\.title) == ["Bar", "Eatery"])
    }

    @Test func `Places without a neighborhood are last`() {
        let groups = places.byNeighborhood(locale: english)
        #expect(groups.map(\.neighborhood?.name) == ["Bushwick", "Williamsburg", nil])
        #expect(groups.map { $0.places.map(\.title) } == [["Bar", "Eatery"], ["Ace", "Cafe"], ["Diner", "Forge"]])
    }

    @Test func `A place opens in Maps by where it is, by its address, or not at all`() {
        var place = Self.place("Ace & Co", at: (40.5, -73.5))
        #expect(place.mapsURL?.absoluteString == "https://maps.apple.com/?q=Ace%20%26%20Co&ll=40.5,-73.5")
        place.latitude = nil
        #expect(place.mapsURL == nil)
        place.address = "1 Main St\nBrooklyn"
        #expect(place.mapsURL?.absoluteString == "https://maps.apple.com/?q=Ace%20%26%20Co,%201%20Main%20St,%20Brooklyn")
    }

    @Test func `Directions go to a place's address, to its coordinates, or nowhere`() {
        var place = Self.place("Ace", at: (40.5, -73.5))
        #expect(place.directionsURL?.absoluteString == "maps://?daddr=40.5,-73.5&dirflg=d")
        place.address = "Brooklyn, NY"
        #expect(place.directionsURL?.absoluteString == "maps://?daddr=40.5,-73.5&dirflg=d")
        place.latitude = nil
        #expect(place.directionsURL == nil)
        place.address = "1 Main St\nBrooklyn"
        place.hasStreetAddress = true
        #expect(place.directionsURL?.absoluteString == "maps://?daddr=1%20Main%20St,%20Brooklyn&dirflg=d")
        #expect(Self.place("Forge").directionsURL == nil)
    }

    #if os(iOS) && canImport(CarPlay)
    @Test @MainActor func `Changing languages replaces only a localized CarPlay title and keeps its page`() throws {
        let original = CPListTemplate(title: "Places", sections: [])
        var opened = OpenedCarPlaces(template: original, filter: nil, start: 11)
        #expect(opened.replacement(for: "Places") == nil)
        let spanish = try #require(opened.replacement(for: "Lugares"))
        opened.template = spanish
        #expect(opened.template?.title == "Lugares")
        #expect(opened.start == 11)
        #expect(opened.replacement(for: "Lugares") == nil)

        let named = CPListTemplate(title: "Bushwick", sections: [])
        let filtered = OpenedCarPlaces(template: named, filter: (.neighborhood, "bushwick"), start: 0)
        #expect(filtered.replacement(for: "Lugares") == nil)
    }
    #endif

    @Test func `A car lists the busiest neighborhoods and then the cuisines it has room for`() {
        let all = places.carTerms(limit: 100, locale: english)
        #expect(all.neighborhoods.map(\.term.name) == ["Bushwick", "Williamsburg"])
        #expect(all.cuisines.map(\.term.name) == ["Pizza", "Éthiopien", "French"])
        let some = places.carTerms(limit: 3, locale: english)
        #expect(some.neighborhoods == all.neighborhoods && some.cuisines.map(\.term.name) == ["Pizza"])
        let few = places.carTerms(limit: 1, locale: english)
        #expect(few.neighborhoods.map(\.term.name) == ["Bushwick"] && few.cuisines.isEmpty)
        #expect(places.carTerms(limit: -1, locale: english) == CarPlaceTerms(neighborhoods: [], cuisines: []))
    }

    @Test func `A car's pages have every place once`() {
        #expect(places.carPage(from: 0, limit: 6).places == places)
        #expect(places.carPage(from: 0, limit: 6).next == nil)
        var pages: [[String]] = []
        var start: Int? = 0
        while let from = start {
            let page = places.carPage(from: from, limit: 3)
            pages.append(page.places.map(\.title))
            start = page.next
        }
        #expect(pages == [["Ace", "Bar"], ["Cafe", "Diner"], ["Eatery", "Forge"]])
    }

    @Test(arguments: [(PlaceTermKind?.none, "Pizza · Williamsburg"), (.cuisine, "Williamsburg"), (.neighborhood, "Pizza")])
    func `A place's words leave out what its list has in common`(shared: PlaceTermKind?, words: String) {
        #expect(places[0].about(leavingOut: shared) == "\(String(inAppLanguage: .restaurant)) · \(words)")
    }

    @Test(
        arguments: [
            (false, "Pizza", "🍕"), (false, "Korean", "🍲"), (false, "Newly added", "🍽️"), (false, nil, "🍽️"),
            (true, nil, "🍸"), (true, "Burgers", "🍸"),
        ] as [(Bool, String?, String)])
    func `A place's emoji is its cuisine's, a bar's, or a plate`(isBar: Bool, cuisine: String?, emoji: String) {
        #expect(Self.place("Ace", isBar: isBar, cuisine: cuisine).emoji == emoji)
    }

    @Test func `Car sections collapse before trailing actions would be trimmed`() {
        let browsing: [(header: String?, items: [String])] = [
            ("Neighborhoods", ["Bushwick", "Williamsburg"]), ("Cuisines", ["Pizza"]),
        ]
        let trailing = ["View All 6 Places", "Try Again"]

        let full = carSections(browsing, trailing: trailing, maxSections: 3)
        #expect(full.map(\.header) == ["Neighborhoods", "Cuisines", nil])
        #expect(full.map(\.items) == [["Bushwick", "Williamsburg"], ["Pizza"], trailing])

        let two = carSections(browsing, trailing: trailing, maxSections: 2)
        #expect(two.map(\.header) == [nil, nil])
        #expect(two.map(\.items) == [["Bushwick", "Williamsburg", "Pizza"], trailing])

        let one = carSections(browsing, trailing: trailing, maxSections: 1)
        #expect(one.map(\.header) == [nil])
        #expect(one.map(\.items) == [["Bushwick", "Williamsburg", "Pizza", "View All 6 Places", "Try Again"]])

        let singleTerm = carSections([("Neighborhoods", ["Bushwick"]), ("Cuisines", [])], trailing: trailing, maxSections: 2)
        #expect(singleTerm.map(\.header) == ["Neighborhoods", nil])
        #expect(singleTerm.map(\.items) == [["Bushwick"], trailing])
    }

    @Test func `Only a movable map can leave a distant place out of view`() throws {
        let coordinates = places.compactMap(\.coordinate)
        #expect(coordinates.count == 4)
        let size = CGSize(width: 360, height: 400)
        let busiest = PlacesMapLayout.busiest(coordinates)
        #expect(busiest.count == 3)
        let rect = try #require(PlacesMapLayout.opening(places, in: size, movable: true))
        for coordinate in busiest { #expect(rect.contains(MKMapPoint(coordinate))) }
        #expect(!rect.contains(MKMapPoint(coordinates[2])))
        #expect(abs(rect.width / rect.height - 0.9) < 0.001)
        let fixed = try #require(PlacesMapLayout.opening(places, in: size, movable: false))
        for coordinate in coordinates { #expect(fixed.contains(MKMapPoint(coordinate))) }
    }

    @Test func `The remote can read long paragraphs in order without losing words`() {
        var place = places[0]
        #expect(place.descriptionBlocks.isEmpty)
        place.description = "Get the square slice."
        #expect(place.descriptionBlocks == ["Get the square slice."])
        let paragraph = String(repeating: "Try the pizza. ", count: 100)
        place.description = paragraph + "\n\n   Last line.  "
        let blocks = place.descriptionBlocks
        #expect(blocks.allSatisfy { !$0.isEmpty && $0.count <= 320 })
        #expect(blocks.dropLast().joined(separator: " ") == paragraph.trimmingCharacters(in: .whitespaces))
        #expect(blocks.last == "Last line.")
        let word = String(repeating: "🍕", count: 700)
        place.description = word
        #expect(place.descriptionBlocks.count > 1)
        #expect(place.descriptionBlocks.joined() == word)
    }

    @Test func `A single place is not as close as it could be, and nothing has no map`() throws {
        let size = CGSize(width: 360, height: 400)
        let rect = try #require(PlacesMapLayout.rect(showing: [CLLocationCoordinate2D(latitude: 40, longitude: -73)], in: size))
        #expect(abs(rect.width / 360 - PlacesMapLayout.closestOpening) < 0.001)
        #expect(PlacesMapLayout.rect(showing: [], in: size) == nil)
        #expect(PlacesMapLayout.busiest([]).isEmpty)
    }

    @Test func `Pins that overlap are one until the map is close enough`() throws {
        let far = PlacesMapLayout.pins(places, scale: 64)
        #expect(far.map(\.places.count) == [2, 1, 1])
        #expect(PlacesMapLayout.pins(places, scale: PlacesMapLayout.closest).map(\.places.count) == [1, 1, 1, 1])
        let size = CGSize(width: 360, height: 400)
        let opened = try #require(PlacesMapLayout.rect(openingUp: far[0], in: size, scale: 64))
        #expect(opened.width <= 360 * 32)
        #expect(PlacesMapLayout.pins(places, scale: PlacesMapLayout.step(opened.width / 360)).count == 4)
    }

    @Test func `Places at the same spot stay one pin, which opens them all`() throws {
        let together = [Self.place("Deli", at: (40.71894, -73.9554)), Self.place("Pub", at: (40.71894, -73.9554))]
        let size = CGSize(width: 360, height: 400)
        for scale in [0.5, PlacesMapLayout.closest, 64] {
            let pins = PlacesMapLayout.pins(together, scale: scale)
            #expect(pins.map(\.places) == [together])
            #expect(PlacesMapLayout.rect(openingUp: pins[0], in: size, scale: scale) == nil)
        }
        // Another place farther off is worth coming closer for.
        let group = PlacesMapLayout.pins(together + [places[0]], scale: 256)
        #expect(group.count == 1 && PlacesMapLayout.rect(openingUp: group[0], in: size, scale: 256) != nil)
    }

    @Test func `Pins regroup in steps that are never closer than the map`() {
        for scale in [5.0, 64, 70, 90.6, 100, 128, 5000] {
            let step = PlacesMapLayout.step(scale)
            #expect(step >= scale * 0.99 && step < scale * 1.43)
        }
    }

    @Test func `Larger pins group sooner and leave wider margins`() throws {
        let size = CGSize(width: 360, height: 400)
        let coordinates = PlacesMapLayout.busiest(places.compactMap(\.coordinate))
        let normal = try #require(PlacesMapLayout.rect(showing: coordinates, in: size))
        let wide = try #require(PlacesMapLayout.rect(showing: coordinates, in: size, marginScale: 29.0 / 17.0))
        #expect(wide.width > normal.width)
        #expect(wide.height > normal.height)

        let compact = PlacesMapLayout.pins(places, scale: 20)
        let larger = PlacesMapLayout.pins(places, scale: 20, spacing: PlacesMapLayout.pinSpacing * 29 / 17)
        #expect(compact.count == 4)
        #expect(larger.count == 3)
    }

    @Test func `Reads a place with everything and one with only its name`() async {
        let full = await PlacesQuery.Data.Establishments.Edge.Node.from(
            Mock<Establishment>(
                address: " 1 Main St ", coordinates: Mock<EstablishmentCoordinates>(latitude: 40, longitude: -73),
                cuisine: Mock<Cuisine>(id: "1", name: "Pizza", slug: "pizza"), description: " ", id: "a", slug: "ace",
                streetAddress: "1 Main St", title: "Ace",
                type: .case(.restaurant), website: "javascript:alert(1)"))
        let place = PlaceSummary(full)
        #expect(place.address == "1 Main St")
        #expect(place.directionsURL?.absoluteString == "maps://?daddr=1%20Main%20St&dirflg=d")
        #expect(place.description == nil && place.website == nil && !place.isBar)
        #expect(place.coordinate?.latitude == 40 && place.cuisine?.name == "Pizza")
        let bare = await PlacesQuery.Data.Establishments.Edge.Node.from(
            Mock<Establishment>(id: "b", slug: "bar", title: "Bar", type: .case(.bar)))
        #expect(PlaceSummary(bare) == PlaceSummary(id: "b", slug: "bar", title: "Bar", isBar: true))
    }
}
