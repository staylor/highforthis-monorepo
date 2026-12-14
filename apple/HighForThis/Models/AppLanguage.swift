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

    /// The locale for one of the app's languages where the device is: Spanish on a phone in the United States is
    /// es_US, which has that country's dates and numbers.
    static func locale(for language: String, in region: Locale = .current) -> Locale {
        var written = Locale.Language.Components(identifier: language)
        written.region = written.region ?? region.region
        var components = Locale.Components(locale: region)
        components.languageComponents = written
        return Locale(components: components)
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
