import Foundation
import SwiftUI
import Testing

@testable import HighForThis

struct SettingsTests {
    /// Settings that keep nothing, on a device in English in the United States, with what they wrote in.
    private func settings(device: [String] = ["en-US"], launchLanguage: String = "en") -> (AppSettings, () -> Locale?) {
        var written: Locale?
        let settings = AppSettings(
            defaults: nil, languages: ["en", "es", "fr"], launchLanguage: launchLanguage, deviceLanguages: { device },
            use: { written = $0 })
        return (settings, { written })
    }

    @Test func `The app follows the device until the reader chooses`() {
        let (settings, written) = settings()

        #expect(settings.appearance == .system)
        #expect(settings.appearance.colorScheme == nil)
        #expect(settings.language == nil)
        // The language the app was opened in needs nothing written over it
        #expect(settings.locale == .autoupdatingCurrent)
        #expect(written() == nil)
    }

    @Test func `A chosen language is written at once`() {
        let (settings, written) = settings()

        settings.language = "es"

        #expect(settings.locale.language.languageCode == "es")
        #expect(written()?.language.languageCode == "es")
    }

    @Test func `The device's language comes back when the app was opened in another`() {
        // Opened in Spanish, which the reader chose before, on a device in French
        let (settings, written) = settings(device: ["fr-FR", "en-US"], launchLanguage: "es")

        settings.language = nil

        #expect(settings.locale.language.languageCode == "fr")
        #expect(written()?.language.languageCode == "fr")
    }

    @Test func `Following the device restores its region before a relaunch`() {
        let (settings, written) = settings(device: ["de-DE", "en-GB"], launchLanguage: "fr")
        settings.language = "en"
        #expect(written() == Locale(identifier: "en-US"))
        settings.language = nil
        #expect(settings.locale == Locale(identifier: "en-GB"))
        #expect(written() == settings.locale)
    }

    @Test func `Only errors in the string catalog can show details`() {
        #expect(URLError(.cannotConnectToHost).readerMessage == nil)
        #expect(MissingDataError().readerMessage == String(inAppLanguage: .missingData))
        #expect(PaginationError().readerMessage == String(inAppLanguage: .couldNotLoadNextPage))
    }

    @Test func `The choices are kept for the next launch`() throws {
        let domain = "SettingsTests-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: domain))
        defer { defaults.removePersistentDomain(forName: domain) }
        func launch() -> AppSettings {
            AppSettings(
                defaults: defaults, domain: domain, languages: ["en", "es", "fr"], launchLanguage: "en",
                deviceLanguages: { ["en-US"] }, use: { _ in })
        }

        let first = launch()
        first.appearance = .dark
        first.language = "fr"
        #expect(defaults.persistentDomain(forName: domain)?["AppleLanguages"] as? [String] == ["fr-FR"])
        let second = launch()

        #expect(second.appearance == .dark)
        #expect(second.language == "fr")
        #expect(second.locale == Locale(identifier: "fr-FR"))
        // And the device's language is what's kept when the reader goes back to it
        second.language = nil
        #expect(launch().language == nil)
    }

    @Test func `A language the system kept is one of the app's`() throws {
        // The app's page in Settings writes the language with a region
        let domain = "SettingsTests-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: domain))
        defer { defaults.removePersistentDomain(forName: domain) }
        defaults.set(["es-US", "en-US"], forKey: "AppleLanguages")

        let settings = AppSettings(
            defaults: defaults, domain: domain, languages: ["en", "es", "fr"], launchLanguage: "es",
            deviceLanguages: { ["en-US"] }, use: { _ in })

        #expect(settings.language == "es")
        #expect(settings.locale == Locale(identifier: "es-MX"))
    }

    @Test func `A chosen appearance is light or dark`() {
        let (settings, _) = settings()

        settings.appearance = .dark
        #expect(settings.appearance.colorScheme == .dark)
        settings.appearance = .light
        #expect(settings.appearance.colorScheme == .light)
    }

    @Test(arguments: [("en", "en-US"), ("es", "es-MX"), ("fr", "fr-FR"), ("pt", "pt-BR")])
    func `A language uses its format locale from the string catalog`(language: String, locale: String) {
        #expect(AppLanguage.locale(for: language) == Locale(identifier: locale))
    }

    @Test(arguments: [("en", "English"), ("es", "Español"), ("fr", "Français"), ("pt", "Português")])
    func `Languages are named in themselves`(language: String, name: String) {
        #expect(AppLanguage.name(of: language) == name)
    }

    @Test(arguments: [
        ("en_US", "Podcast Episodes"), ("es_US", "Episodios del podcast"), ("fr_FR", "Épisodes du podcast"),
        ("pt_BR", "Episódios do podcast"),
    ])
    func `Strings are in the language asked for`(locale: String, words: String) {
        #expect(String(inAppLanguage: "podcastEpisodes", locale: Locale(identifier: locale)) == words)
    }

    #if os(macOS)
    /// The Mac's menu bar has the same choices as the gear, each a menu of its own under View.
    @Test func `The Mac's menu bar has the choices`() throws {
        let appearance = try #require(menuBarMenu(named: "Appearance"))
        #expect(appearance.items.map(\.title) == ["System", "Light", "Dark"])
        let language = try #require(menuBarMenu(named: "Language"))
        #expect(language.items.map(\.title) == ["System"] + AppSettings.shared.languages.map(AppLanguage.name(of:)))
    }

    private func menuBarMenu(named title: String) -> NSMenu? {
        let menus = NSApp.mainMenu?.items.compactMap(\.submenu) ?? []
        return menus.compactMap { $0.item(withTitle: title)?.submenu }.first
    }
    #endif
}
