import Foundation
import SwiftUI
import Testing

@testable import HighForThis

@MainActor struct SettingsTests {
    /// Settings that keep nothing, on a device in English in the United States, with what they wrote in.
    private func settings(device: [String] = ["en-US"], launchLanguage: String = "en") -> (AppSettings, () -> Locale?) {
        var written: Locale?
        let settings = AppSettings(
            defaults: nil, languages: ["en", "es", "fr"], launchLanguage: launchLanguage, deviceLanguages: { device },
            use: { written = $0 })
        return (settings, { written })
    }

    @Test func theAppFollowsTheDeviceUntilTheReaderChooses() {
        let (settings, written) = settings()

        #expect(settings.appearance == .system)
        #expect(settings.appearance.colorScheme == nil)
        #expect(settings.language == nil)
        // The language the app was opened in needs nothing written over it
        #expect(settings.locale == .autoupdatingCurrent)
        #expect(written() == nil)
    }

    @Test func aChosenLanguageIsWrittenAtOnce() {
        let (settings, written) = settings()

        settings.language = "es"

        #expect(settings.locale.language.languageCode == "es")
        #expect(written()?.language.languageCode == "es")
    }

    @Test func theDevicesLanguageComesBackWhenTheAppWasOpenedInAnother() {
        // Opened in Spanish, which the reader chose before, on a device in French
        let (settings, written) = settings(device: ["fr-FR", "en-US"], launchLanguage: "es")

        settings.language = nil

        #expect(settings.locale.language.languageCode == "fr")
        #expect(written()?.language.languageCode == "fr")
    }

    @Test func followingTheDeviceRestoresItsRegionBeforeRelaunch() {
        let (settings, written) = settings(device: ["de-DE", "en-GB"], launchLanguage: "fr")
        settings.language = "en"
        #expect(written() == Locale(identifier: "en-US"))
        settings.language = nil
        #expect(settings.locale == Locale(identifier: "en-GB"))
        #expect(written() == settings.locale)
    }

    @Test func onlyCatalogErrorsCanShowDetails() {
        #expect(URLError(.cannotConnectToHost).readerMessage == nil)
        #expect(MissingDataError().readerMessage == String(inAppLanguage: .missingData))
        #expect(PaginationError().readerMessage == String(inAppLanguage: .couldNotLoadNextPage))
    }

    @Test func theChoicesAreKeptForTheNextLaunch() throws {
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

    @Test func aLanguageTheSystemKeptIsOneOfTheApps() throws {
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

    @Test func aChosenAppearanceIsLightOrDark() {
        let (settings, _) = settings()

        settings.appearance = .dark
        #expect(settings.appearance.colorScheme == .dark)
        settings.appearance = .light
        #expect(settings.appearance.colorScheme == .light)
    }

    @Test func aLanguageUsesItsCatalogFormatLocale() {
        #expect(AppLanguage.locale(for: "en") == Locale(identifier: "en-US"))
        #expect(AppLanguage.locale(for: "es") == Locale(identifier: "es-MX"))
        #expect(AppLanguage.locale(for: "fr") == Locale(identifier: "fr-FR"))
    }

    @Test func languagesAreNamedInThemselves() {
        #expect(AppLanguage.name(of: "en") == "English")
        #expect(AppLanguage.name(of: "es") == "Español")
        #expect(AppLanguage.name(of: "fr") == "Français")
    }

    @Test func stringsAreInTheLanguageAsked() {
        #expect(String(inAppLanguage: "podcastEpisodes", locale: Locale(identifier: "es_US")) == "Episodios del podcast")
        #expect(String(inAppLanguage: "podcastEpisodes", locale: Locale(identifier: "fr_FR")) == "Épisodes du podcast")
        #expect(String(inAppLanguage: "podcastEpisodes", locale: Locale(identifier: "en_US")) == "Podcast Episodes")
    }

    #if os(macOS)
    /// The Mac's menu bar has the same choices as the gear, each a menu of its own under View.
    @Test func theMacsMenuBarHasTheChoices() throws {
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
