import Foundation
import Synchronization

/// The language the app's words and dates are in: the one the app was opened in, until the reader chooses another
/// in the app. `AppSettings` keeps the choice here, where code that isn't a view can read it.
nonisolated enum AppLanguage {
    private static let chosen = Mutex<Locale?>(nil)

    /// The locale to write words, dates and numbers in.
    static var locale: Locale {
        chosen.withLock { $0 } ?? .autoupdatingCurrent
    }

    /// Writes in `locale` from here on, or with nil, in the language the app was opened in.
    static func use(_ locale: Locale?) {
        chosen.withLock { $0 = locale }
    }

    /// Whose dates, times and numbers each of the catalog's languages follows, held to `catalog.json` by `shared`'s test.
    static let formats = ["en": "en-US", "es": "es-MX", "fr": "fr-FR"]

    /// The identifier with its format region for one of the catalog's languages: `es-MX` for `es`.
    static func formatIdentifier(for language: String) -> String {
        formats[language] ?? language
    }

    /// The locale for one of the app's chosen languages: its catalog format locale (`es_MX` for day-first dates and
    /// 12-hour times, `fr_FR` for 24-hour times), rather than stamping the device's region onto a regionless code.
    static func locale(for language: String) -> Locale {
        Locale(identifier: formatIdentifier(for: language))
    }

    /// A language's name in that language, as a list of languages has it: Español.
    static func name(of language: String) -> String {
        let locale = Locale(identifier: language)
        let name = locale.localizedString(forIdentifier: language) ?? language
        return name.prefix(1).capitalized(with: locale) + name.dropFirst()
    }
}

nonisolated extension String {
    /// One of the catalog's strings in the app's language. `String(localized:)` alone reads it in the language the
    /// app was opened in, whatever the reader has chosen since.
    init(inAppLanguage resource: LocalizedStringResource, locale: Locale = AppLanguage.locale) {
        var resource = resource
        resource.locale = locale
        self.init(localized: resource)
    }
}
