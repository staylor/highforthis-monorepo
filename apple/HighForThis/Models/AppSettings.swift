import SwiftUI

/// Whether the app is light or dark: as the device is, or as the reader chose.
enum Appearance: String, CaseIterable {
    case system, light, dark

    var colorScheme: ColorScheme? {
        switch self {
        case .system: nil
        case .light: .light
        case .dark: .dark
        }
    }

    var title: LocalizedStringResource {
        switch self {
        case .system: .followSystem
        case .light: .light
        case .dark: .dark
        }
    }
}

/// The reader's choices of appearance and language, which the app keeps from one launch to the next.
@Observable final class AppSettings {
    static let shared: AppSettings = {
        #if DEBUG
        // A test's choices end with its launch
        if UITestFixtures.isEnabled { return AppSettings(defaults: nil) }
        #endif
        return AppSettings(defaults: .standard)
    }()

    var appearance: Appearance {
        didSet { defaults?.set(appearance.rawValue, forKey: Self.appearanceKey) }
    }

    /// One of `languages`, or nil for the device's language.
    var language: String? {
        didSet {
            // The system reads an app's language from here when it opens the app, and the app's page in Settings
            // writes it here, so the next launch is in the language through and through.
            if let language {
                defaults?.set([AppLanguage.formatIdentifier(for: language)], forKey: Self.languagesKey)
            } else {
                defaults?.removeObject(forKey: Self.languagesKey)
            }
            write()
        }
    }

    /// The languages the app is in.
    let languages: [String]

    /// The locale for the app's views, which words, dates and numbers follow.
    private(set) var locale = Locale.autoupdatingCurrent

    private let defaults: UserDefaults?
    private let launchLanguage: String?
    private let deviceLanguages: () -> [String]
    private let use: (Locale?) -> Void

    private static let appearanceKey = "appearance"
    private static let languagesKey = "AppleLanguages"

    /// - Parameters:
    ///   - defaults: Where the choices are kept, or nil to keep them only while the app is open.
    ///   - domain: The name of the defaults' own domain, which is the app's.
    ///   - launchLanguage: The language the app was opened in, which its strings are in without being asked.
    ///   - deviceLanguages: The device's languages, in the reader's order, while the app has none of its own.
    ///   - use: Takes the locale for code that isn't a view, or nil for the language the app was opened in.
    init(
        defaults: UserDefaults?,
        domain: String? = Bundle.main.bundleIdentifier,
        languages: [String] = Bundle.main.localizations.filter { $0 != "Base" }.sorted(),
        launchLanguage: String? = Bundle.main.preferredLocalizations.first,
        deviceLanguages: @escaping () -> [String] = { Locale.preferredLanguages },
        use: @escaping (Locale?) -> Void = AppLanguage.use
    ) {
        self.defaults = defaults
        self.languages = languages
        self.launchLanguage = launchLanguage
        self.deviceLanguages = deviceLanguages
        self.use = use
        appearance = defaults?.string(forKey: Self.appearanceKey).flatMap(Appearance.init) ?? .system
        // The app's own domain alone: read through the defaults, the key has the device's languages in it too
        let kept = domain.flatMap { defaults?.persistentDomain(forName: $0)?[Self.languagesKey] as? [String] }?.first
        language = kept.flatMap { Self.match($0, among: languages) }
        write()
    }

    /// The one of `languages` that a language the reader asked for is: es for es-419. Nil when it's none of them.
    private static func match(_ asked: String, among languages: [String]) -> String? {
        let code = Locale.Language(identifier: asked).languageCode
        return Bundle.preferredLocalizations(from: languages, forPreferences: [asked]).first {
            Locale.Language(identifier: $0).languageCode == code
        }
    }

    /// An explicit choice uses the catalog region. On returning to System, restore the device's
    /// preferred variant of the supported language, even before the app has been relaunched.
    private func write() {
        if let language {
            locale = AppLanguage.locale(for: language)
            use(locale)
            return
        }
        let preferences = deviceLanguages()
        let written = Bundle.preferredLocalizations(from: languages, forPreferences: preferences).first
        if let written, written != launchLanguage {
            let preferred = preferences.first { Self.match($0, among: languages) == written }
            locale = Locale(identifier: preferred ?? written)
            use(locale)
        } else {
            locale = .autoupdatingCurrent
            use(nil)
        }
    }
}
