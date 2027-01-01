#if os(iOS) && canImport(CarPlay)
import CarPlay
import Testing
import UIKit

@testable import HighForThis

@MainActor struct CarPlayRowsTests {
    private let placeholder = UIImage(systemName: "music.mic")
    private let picture = UIImage(systemName: "star")

    @Test func `Each of an artist's rows is replaced when the artist's picture arrives`() {
        var rows = CarPlayRows<String>()
        let nights = ["Friday", "Saturday"]
        rows.beginUpdate()
        let waiting = nights.map { rows.row(for: $0, text: "Dark Star Orchestra", detail: "The Capitol Theatre", picture: placeholder) }

        rows.beginUpdate()
        let pictured = nights.map { rows.row(for: $0, text: "Dark Star Orchestra", detail: "The Capitol Theatre", picture: picture) }

        for (old, new) in zip(waiting, pictured) {
            #expect(old !== new)
            #expect(new.text == "Dark Star Orchestra")
            #expect(new.detailText == "The Capitol Theatre")
            #expect(new.image != nil)
        }
    }

    @Test func `A row with the same picture is kept and its words brought up to date`() {
        var rows = CarPlayRows<String>()
        rows.beginUpdate()
        let first = rows.row(for: "Friday", text: "Phish", detail: "Madison Square Garden", picture: picture)

        rows.beginUpdate()
        let second = rows.row(for: "Friday", text: "Phish and Friends", detail: "The Garden", picture: picture)

        #expect(first === second)
        #expect(second.text == "Phish and Friends")
        #expect(second.detailText == "The Garden")
    }

    @Test func `A row that left the list isn't kept`() {
        var rows = CarPlayRows<String>()
        rows.beginUpdate()
        let first = rows.row(for: "Friday", text: "Phish", detail: "Madison Square Garden", picture: picture)

        rows.beginUpdate()
        rows.beginUpdate()
        let second = rows.row(for: "Friday", text: "Phish", detail: "Madison Square Garden", picture: picture)

        #expect(first !== second)
    }
}
#endif
