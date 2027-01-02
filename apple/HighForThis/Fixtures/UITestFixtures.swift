#if DEBUG
import Apollo
import Foundation
import Synchronization

nonisolated enum UITestFixtures {
    static let isEnabled =
        ProcessInfo.processInfo.arguments.contains("-ui-testing")
        || ProcessInfo.processInfo.environment["HIGHFORTHIS_TESTING"] == "1"

    static func client(scenario: String = ProcessInfo.processInfo.environment["UI_TEST_SCENARIO"] ?? "normal") -> ApolloClient {
        let store = ApolloStore(cache: InMemoryNormalizedCache())
        let transport = RequestChainNetworkTransport(
            urlSession: FixtureSession(scenario: scenario),
            interceptorProvider: DefaultInterceptorProvider.shared,
            store: store,
            endpointURL: URL(string: "https://fixtures.highforthis.test/graphql")!
        )
        return ApolloClient(networkTransport: transport, store: store)
    }

    static let audioURL: URL = {
        let url = FileManager.default.temporaryDirectory.appending(path: "highforthis-test-audio.wav")
        let sampleCount: UInt32 = 8_000 * 120
        let byteCount = sampleCount * 2
        var data = Data("RIFF".utf8)
        func append<T: FixedWidthInteger>(_ value: T) {
            var value = value.littleEndian
            withUnsafeBytes(of: &value) { data.append(contentsOf: $0) }
        }
        append(byteCount + 36)
        data.append(Data("WAVEfmt ".utf8))
        append(UInt32(16))
        append(UInt16(1))
        append(UInt16(1))
        append(UInt32(8_000))
        append(UInt32(16_000))
        append(UInt16(2))
        append(UInt16(16))
        data.append(Data("data".utf8))
        append(byteCount)
        data.append(Data(count: Int(byteCount)))
        try! data.write(to: url, options: .atomic)
        return url
    }()

    static func mediaURL(_ fileName: String) -> URL {
        fileName == "fixture.wav" ? audioURL : FileManager.default.temporaryDirectory.appending(path: "missing-highforthis-fixture.wav")
    }
}

/// An in-process session also works on watchOS, where URLSession can proxy requests outside the app.
private nonisolated final class FixtureSession: ApolloURLSession {
    private let requests = Mutex<[String: Int]>([:])
    private let scenario: String
    private static let null = NSNull()

    init(scenario: String) { self.scenario = scenario }

    func chunks(for request: URLRequest) async throws -> (any AsyncChunkSequence, URLResponse) {
        try Task.checkCancellation()
        guard let url = request.url, let body = request.httpBody,
            let json = try JSONSerialization.jsonObject(with: body) as? [String: Any],
            let operation = json["operationName"] as? String
        else { throw URLError(.badServerResponse) }
        let variables = json["variables"] as? [String: Any] ?? [:]
        let attempt = requests.withLock { requests in
            requests[operation, default: 0] += 1
            return requests[operation, default: 0]
        }
        if scenario == "renamed" || scenario == "failRefresh", attempt > 1 {
            // As long as a real answer to a refresh takes, so what cancels the refresh has the time to.
            try await Task.sleep(for: .milliseconds(300))
        }
        let response: [String: Any]
        if (scenario == "failOnce" && attempt == 1 && operation == "Shows") || (scenario == "failRefresh" && attempt == 2)
            || scenario == "graphqlError" || (scenario == "failSearchOnce" && attempt == 1 && operation == "Search")
        {
            response = ["data": ["__typename": "Query", "shows": Self.null], "errors": [["message": "Temporary fixture failure"]]]
        } else {
            response = ["data": try Self.data(operation: operation, variables: variables, scenario: scenario, attempt: attempt)]
        }
        let data = try JSONSerialization.data(withJSONObject: response)
        let http = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!
        return (Chunk(data: data), http)
    }

    private nonisolated struct Chunk: AsyncChunkSequence, AsyncIteratorProtocol {
        var data: Data?

        func makeAsyncIterator() -> Self { self }

        mutating func next() async -> Data? {
            defer { data = nil }
            return data
        }
    }

    private static var artist: [String: Any] {
        [
            "__typename": "Artist", "id": "artist", "name": "Sample Artist", "slug": "sample-artist",
            "website": "https://example.com/artist", "appleMusic": null,
        ]
    }
    private static var venue: [String: Any] {
        [
            "__typename": "Venue", "id": "venue", "name": "Sample Hall", "slug": "sample-hall",
            "address": "123 Music Street", "capacity": "1,000", "website": "https://example.com/venue",
            "city": "Brooklyn", "state": "NY",
            "coordinates": ["__typename": "VenueCoordinates", "latitude": 40.719, "longitude": -73.938],
            "mapPreviewPath": "maps/venue/v1/40.71900,-73.93800",
        ]
    }

    private static func show(_ index: Int, year: Int = 2025) -> [String: Any] {
        [
            "__typename": "Show", "id": "show-\(year)-\(index)", "title": "Evening Set \(index + 1)",
            "schedule": ["__typename": "ShowSchedule", "localDate": "\(year)-11-05", "localTime": "20:00"],
            // The schedule on New York's clocks, as the API answers it: 8 PM on November 5
            "url": "https://example.com/tickets", "artists": [artist], "venue": venue,
        ]
    }

    private static func connection(
        _ type: String, items: [[String: Any]], after: String? = nil, years: [Int] = [], pageSize: Int = 2
    ) -> [String: Any] {
        let offset = after.flatMap(Int.init) ?? 0
        let page = Array(items.dropFirst(offset).prefix(pageSize))
        return [
            "__typename": "\(type)Connection", "count": items.count, "years": years,
            "edges": page.map { ["__typename": "\(type)Edge", "node": $0] },
            "pageInfo": [
                "__typename": "PageInfo", "endCursor": page.isEmpty ? null : String(offset + page.count) as Any,
                "hasNextPage": offset + page.count < items.count,
            ],
        ]
    }

    private static func data(operation: String, variables: [String: Any], scenario: String, attempt: Int) throws -> [String: Any] {
        let after = variables["after"] as? String
        // Without a year, the most recent: 2025, the first of the years
        let year = variables["year"] as? Int ?? 2025
        // A year chosen from the menu that has no shows, as one could after they're deleted
        // A show or a post whose title changes on the server while its page is open
        let renamed = scenario == "renamed" && attempt > 1 ? ["title": "Renamed"] : [:]
        let emptyYear = scenario == "emptyYear" && variables["year"] is Int
        let shows = scenario == "empty" || emptyYear ? [] : (0..<5).map { show($0, year: year) }
        let showConnection = connection("Show", items: shows, after: after, years: [2025, 2019])
        var result: [String: Any] = ["__typename": "Query"]
        switch operation {
        case "NextShow": result["shows"] = connection("Show", items: Array(shows.prefix(1)))
        case "Shows": result["shows"] = showConnection
        case "Show":
            result["show"] = variables["id"] as? String == "missing" ? null : show(0).merging(renamed) { _, new in new }
        case "Artist":
            result.merge(["artist": artist, "shows": showConnection, "attended": showConnection]) { _, new in new }
        case "Venue":
            result.merge(["venue": venue, "shows": showConnection, "attended": showConnection]) { _, new in new }
        case "Videos":
            result["videos"] = connection("Video", items: scenario == "empty" ? [] : (0..<5).map(video), after: after, years: [2025, 2019])
        case "Podcasts":
            result["podcasts"] = connection("Podcast", items: scenario == "empty" ? [] : (0..<4).map { podcast($0) }, after: after)
        case "Podcast":
            let index = Int((variables["id"] as? String ?? "").replacingOccurrences(of: "podcast-", with: "")) ?? 0
            result["podcast"] = podcast(index, brokenAudio: scenario == "brokenAudio")
        case "Posts":
            result["posts"] = connection("Post", items: scenario == "empty" ? [] : (0..<4).map(post), after: after)
        case "Post":
            let index = Int((variables["slug"] as? String ?? "").replacingOccurrences(of: "post-", with: "")) ?? 0
            result["post"] = post(index).merging(renamed) { _, new in new }
        case "ShowStats":
            let leaders = variables["leaders"] as? Int ?? 20
            var artists = scenario == "empty" ? [] : statsArtists
            // The last tier then has one name, centered, with no name straight under either end of the tier above
            if scenario == "loneArtist" { artists.removeLast() }
            let venues = scenario == "empty" ? [] : statsVenues
            result.merge([
                "artistLeaders": Array(artists.prefix(leaders)), "artists": artists,
                "venueLeaders": Array(venues.prefix(leaders)), "venues": venues,
                "showTotals": [
                    "__typename": "ShowTotals", "artists": artists.count, "venues": venues.count, "shows": 30,
                    "firstLocalDate": artists.isEmpty ? null : "2019-11-05" as Any,
                ],
            ]) { _, new in new }
        case "Places":
            result["establishments"] = connection("Establishment", items: places(scenario: scenario), after: after, pageSize: 4)
        case "Search": result["search"] = search(variables: variables, after: after)
        default: throw URLError(.badServerResponse)
        }
        return result
    }

    /// "nothing" finds nothing, and a misspelled "sampel" only the names most like it. Anything else finds everything:
    /// six shows, more than the search screen has room for, and one or two of the rest.
    private static func search(variables: [String: Any], after: String?) -> [String: Any] {
        let query = variables["query"] as? String ?? ""
        let isFuzzy = query.hasPrefix("sampel")
        func results(_ type: String, _ kind: String, _ items: [[String: Any]]) -> [String: Any] {
            let size = variables[kind] as? Int ?? 0
            // A page here has at most two, as the lists' have, so View All has more to load.
            return connection(type, items: query == "nothing" ? [] : items, after: after, pageSize: size > 4 ? 2 : size)
        }
        return [
            "__typename": "SearchResults", "fuzzy": isFuzzy,
            "artists": results("Artist", "artists", [artist]),
            "venues": results("Venue", "venues", [venue]),
            "establishments": results("Establishment", "establishments", isFuzzy ? [] : [places[0]]),
            "shows": results("Show", "shows", isFuzzy ? [] : (0..<6).map { show($0) }),
            "videos": results("Video", "videos", isFuzzy ? [] : [video(0)]),
            "posts": results("Post", "posts", isFuzzy ? [] : (0..<2).map(post)),
            "podcasts": results("Podcast", "podcasts", isFuzzy ? [] : [podcast(0)]),
        ]
    }

    /// Six places in the order of their names, three of them at one spot, one far from the rest and one with nothing but its
    /// name.
    private static var places: [[String: Any]] {
        [
            place("Corner Pizza", cuisine: "Pizza", neighborhood: "Williamsburg", at: (40.714, -73.957), isDescribed: true),
            place("Far Diner", cuisine: "American", at: (34.05, -118.24)),
            place("Night Bar", isBar: true, neighborhood: "Williamsburg", at: (40.714, -73.957)),
            place("Noodle Room", cuisine: "Thai", neighborhood: "Williamsburg", at: (40.714, -73.957)),
            place("Old Bar", isBar: true),
            place("Second Slice", cuisine: "Pizza", neighborhood: "Bushwick", at: (40.695, -73.92)),
        ]
    }

    private static func places(scenario: String) -> [[String: Any]] {
        if scenario == "longPlace" {
            var result = places
            result[0]["description"] = String(repeating: "Get the square slice. ", count: 150)
            return result
        }
        return switch scenario {
        case "empty": []
        // A search finds one that was added after the list of them loaded.
        case "newPlace": Array(places.dropFirst())
        case "noBars": places.filter { $0["type"] as? String != "BAR" }
        case "noPinnedBars": places.filter { $0["title"] as? String != "Night Bar" }
        default: places
        }
    }

    private static func place(
        _ title: String, isBar: Bool = false, cuisine: String? = nil, neighborhood: String? = nil,
        at point: (latitude: Double, longitude: Double)? = nil, isDescribed: Bool = false
    ) -> [String: Any] {
        let cuisineEmoji = cuisine.map { ["American": "🍗", "Pizza": "🍕", "Thai": "🍜"][$0] ?? "🍽️" }
        func term(_ type: String, _ name: String?) -> Any {
            name.map { name in
                var term = ["__typename": type, "id": "\(type)-\(name)", "name": name, "slug": name.lowercased()]
                if type == "Cuisine" { term["emoji"] = cuisineEmoji }
                return term
            } as Any? ?? null
        }
        let slug = title.lowercased().replacing(" ", with: "-")
        return [
            "__typename": "Establishment", "id": slug, "slug": slug, "title": title, "type": isBar ? "BAR" : "RESTAURANT",
            "emoji": isBar ? "🍸" : (cuisineEmoji ?? "🍽️"),
            "address": point == nil ? null : "1 Sample Street\nBrooklyn, NY 11211" as Any, "city": null,
            "streetAddress": point == nil ? null : "1 Sample Street" as Any,
            "description": isDescribed ? "Get the square slice." as Any : null,
            "website": isDescribed ? "https://example.com/pizza" as Any : null,
            "coordinates": point.map {
                ["__typename": "EstablishmentCoordinates", "latitude": $0.latitude, "longitude": $0.longitude]
            } as Any? ?? null,
            "cuisine": term("Cuisine", cuisine), "neighborhood": term("Neighborhood", neighborhood),
        ]
    }

    private static func video(_ index: Int) -> [String: Any] {
        [
            "__typename": "Video", "id": "video-\(index)", "dataId": "video\(index)",
            "title": "Sample Artist — A Long Song Title, Live at Sample Hall", "thumbnails": [],
        ]
    }

    private static func stat(_ entity: [String: Any], count: Int) -> [String: Any] {
        [
            "__typename": "ShowStat", "count": count, "entity": entity,
            "firstLocalDate": "2019-11-05", "lastLocalDate": "2025-11-05",
        ]
    }

    /// The artists seen most first, led by the sample artist. The 20th and 21st tie, so the leaderboard stops at 19,
    /// and the rest are in tiers: three that were at two shows, then two at one.
    private static var statsArtists: [[String: Any]] {
        [12, 10, 9, 9, 8, 7, 7, 6, 6, 5, 5, 5, 4, 4, 4, 3, 3, 3, 3, 2, 2, 2, 1, 1].enumerated().map { index, count in
            let entity: [String: Any] =
                index == 0
                ? artist
                : [
                    "__typename": "Artist", "id": "artist-\(index + 1)", "name": "Artist \(index + 1)",
                    "slug": "artist-\(index + 1)", "appleMusic": null,
                ]
            return stat(entity, count: count)
        }
    }

    private static var statsVenues: [[String: Any]] {
        [stat(venue, count: 20)]
            + (2...4).map { index in
                stat(
                    [
                        "__typename": "Venue", "id": "venue-\(index)", "name": "Venue \(index)", "slug": "venue-\(index)",
                        "city": index == 4 ? null : "New York" as Any, "state": "NY",
                    ], count: 6 - index)
            }
    }

    private static func podcast(_ index: Int, brokenAudio: Bool = false) -> [String: Any] {
        [
            "__typename": "Podcast", "id": "podcast-\(index)", "date": 1_762_300_800_000.0,
            "title": "Listening Notes \(index + 1)", "description": "A conversation about music, recordings, and live shows.",
            "audio": index == 1
                ? null
                : [
                    "__typename": "AudioUpload", "id": "audio-\(index)", "duration": 120,
                    "destination": "ui-test", "fileName": brokenAudio ? "missing.wav" : "fixture.wav",
                ],
        ]
    }

    private static func element(_ typename: String, type: String, fields: [String: Any]) -> [String: Any] {
        ["__typename": typename, "type": type]
            .merging(fields) { _, new in new }
    }

    private static func text(_ text: String) -> [String: Any] {
        ["__typename": "TextNode", "text": text, "format": 0, "type": "text"]
    }

    /// A list as GraphQL gives it: Lexical's nodes, and the same again as `entries`, each with the index of the entry
    /// it's in. An item's `indented` items are a bulleted list under it, which Lexical keeps in an item of its own,
    /// after the item it's indented under.
    private static func list(_ listType: String, items: [(text: String, indented: [String])]) -> [String: Any] {
        var entries: [[String: Any]] = []
        func entry(_ type: String, in parent: Int?, text: String? = nil, listType: String? = nil) -> Int {
            entries.append([
                "__typename": "ListEntry", "type": type, "parentIndex": parent.map { $0 as Any } ?? null,
                "text": text.map { $0 as Any } ?? null, "format": text == nil ? null : 0 as Any,
                "listType": listType.map { $0 as Any } ?? null, "start": listType == nil ? null : 1 as Any,
            ])
            return entries.count - 1
        }
        func itemNode(_ children: [[String: Any]]) -> [String: Any] {
            element("ListItemNode", type: "listitem", fields: ["value": 1, "children": children])
        }
        func listNode(_ listType: String, children: [[String: Any]]) -> [String: Any] {
            element("ListNode", type: "list", fields: ["listType": listType, "start": 1, "children": children])
        }
        // An item for each text, after its entries
        func textItems(_ texts: [String], in parent: Int?) -> [[String: Any]] {
            texts.map { itemText in
                _ = entry("text", in: entry("listitem", in: parent), text: itemText)
                return itemNode([text(itemText)])
            }
        }
        var children: [[String: Any]] = []
        for item in items {
            children += textItems([item.text], in: nil)
            if !item.indented.isEmpty {
                let indented = entry("list", in: entry("listitem", in: nil), listType: "bullet")
                children.append(itemNode([listNode("bullet", children: textItems(item.indented, in: indented))]))
            }
        }
        return listNode(listType, children: children).merging(["entries": entries]) { _, new in new }
    }

    private static func post(_ index: Int) -> [String: Any] {
        let album: [String: Any] = [
            "__typename": "AlbumNode", "albumId": "123", "artistName": "The Quartet", "name": "Side Two",
            "url": "https://music.apple.com/us/album/123",
            "album": [
                "__typename": "AppleMusicAlbum", "id": "123", "name": "Side Two", "artistName": "The Quartet",
                "url": "https://music.apple.com/us/album/123", "cover": "https://fixtures.highforthis.test/cover.jpg",
                "artwork": [
                    "__typename": "AppleMusicArtwork", "url": "https://fixtures.highforthis.test/{w}x{h}.jpg", "width": 640, "height": 640,
                ],
            ],
        ]
        return [
            "__typename": "Post", "id": "post-\(index)", "slug": "post-\(index)", "title": "Records Worth Hearing \(index + 1)",
            "date": 1_762_300_800_000.0, "summary": "Notes from the listening room.", "featuredMedia": [],
            "editorState": [
                "__typename": "EditorState",
                "root": element(
                    "ElementNode", type: "root",
                    fields: [
                        "children": (index == 1 ? [album] : []) + [
                            element("HeadingNode", type: "heading", fields: ["tag": "h2", "children": [text("A second listen")]]),
                            element(
                                "ElementNode", type: "paragraph",
                                fields: ["children": [text(String(repeating: "A record rewards a second listen. ", count: 12))]]),
                            element("HeadingNode", type: "heading", fields: ["tag": "h3", "children": [text("The live recording")]]),
                            element("QuoteNode", type: "quote", fields: ["children": [text("Music brings people together.")]]),
                            element("CodeNode", type: "code", fields: ["children": [text("side A\nside B")]]),
                            list("number", items: [("The opening track", []), ("The encore", [])]),
                            list("bullet", items: [("Vinyl", ["Original pressing", "Reissue"]), ("Tape", [])]),
                        ]
                    ]),
            ],
        ]
    }
}
#endif
