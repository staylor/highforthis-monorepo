import Foundation

nonisolated extension TimeZone {
    /// The site's editorial time zone for posts and episodes.
    static let newYork = TimeZone(identifier: "America/New_York")!
}

/// The venue's advertised Gregorian calendar day (YYYY-MM-DD).
nonisolated struct VenueDay: Hashable, Comparable {
    let iso: String

    static func < (lhs: VenueDay, rhs: VenueDay) -> Bool { lhs.iso < rhs.iso }

    init(_ iso: String) { self.iso = iso }

    /// The day it is at `date` in New York, where the API's list of shows to come changes at midnight.
    init(newYorkDayOf date: Date) {
        self.init(date.formatted(Date.ISO8601FormatStyle(timeZone: .newYork).year().month().day().dateSeparator(.dash)))
    }

    var monthStart: VenueDay { VenueDay(String(iso.prefix(7)) + "-01") }

    func formatted(_ style: Date.FormatStyle) -> String {
        formatVenueClock(day: iso, time: nil, style: style) ?? iso
    }
}

nonisolated extension FormatStyle where Self == Date.FormatStyle {
    static var showDay: Self { label(.dateTime.weekday(.abbreviated).month(.abbreviated).day().year()) }
    static var showMonth: Self { label(.dateTime.month(.wide).year()) }
    static var showDayNumber: Self { .dateTime.day(.twoDigits).locale(AppLanguage.locale) }
    static var showWeekday: Self { label(.dateTime.weekday(.abbreviated)) }
    static var showSpokenDay: Self { label(.dateTime.weekday(.wide).month(.wide).day()) }

    /// A show's day as the watch complication shows it, which has no room for the year: "Nov", "Nov 5", "Wed, Nov 5"
    static var showShortMonth: Self { label(.dateTime.month(.abbreviated)) }
    static var showShortDay: Self { label(.dateTime.month(.abbreviated).day()) }
    static var showDayWithoutYear: Self { label(.dateTime.weekday(.abbreviated).month(.abbreviated).day()) }

    /// The day an episode or a post was posted, as their lists show it.
    static var postedDate: Self { inNewYork(label(.dateTime.month(.abbreviated).day().year())) }

    /// The day an episode or a post was posted, as its own page shows it.
    static var postedDay: Self { inNewYork(label(.dateTime.month(.wide).day().year())) }
}

/// The style for a date that stands on its own as a label or a heading, in the app's language. It starts with a
/// capital in the languages that write days and months in lower case: "Diciembre de 2026".
private nonisolated func label(_ style: Date.FormatStyle, in locale: Locale = AppLanguage.locale) -> Date.FormatStyle {
    var style = style.locale(locale)
    style.capitalizationContext = .beginningOfSentence
    return style
}

/// The style, showing New York's clocks rather than the device's.
private nonisolated func inNewYork(_ style: Date.FormatStyle) -> Date.FormatStyle {
    var style = style
    style.calendar = Calendar(identifier: .gregorian)
    style.timeZone = .newYork
    return style
}

nonisolated func venueScheduleLabel(day: String, time: String?, locale: Locale = AppLanguage.locale) -> String? {
    var style = label(.dateTime.weekday(.wide).month(.wide).day().year(), in: locale)
    if time != nil { style = style.hour().minute() }
    return formatVenueClock(day: day, time: time, style: style)
}

/// UTC lets Foundation localize civil fields even when the venue's clock skips or repeats an hour.
private nonisolated func formatVenueClock(day: String, time: String?, style: Date.FormatStyle) -> String? {
    let clock = time.map { String($0.prefix(5)) } ?? "00:00"
    guard let value = try? Date("\(day)T\(clock):00Z", strategy: .iso8601) else { return nil }
    var style = style
    style.calendar = Calendar(identifier: .gregorian)
    style.timeZone = .gmt
    return value.formatted(style)
}
