import SwiftUI

#if os(iOS)
import CarPlay
#endif

@main
struct HighForThisApp: App {
    #if os(iOS)
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    #endif
    @Environment(\.scenePhase) private var scenePhase
    @State private var freshness = Freshness()
    @State private var settings = AppSettings.shared

    init() {
        URLCache.shared = URLCache(memoryCapacity: 32 * 1024 * 1024, diskCapacity: 256 * 1024 * 1024)
        #if os(tvOS)
        TitleType.styleNavigationBars()
        #endif
        #if os(iOS)
        // A title too long for the bar's large type gets smaller rather than end in an ellipsis: "Conciertos recomendados"
        UILabel.appearance(whenContainedInInstancesOf: [UINavigationBar.self]).adjustsFontSizeToFitWidth = true
        #endif
        #if DEBUG && os(iOS)
        // A UI test waits for each animation to end before it looks at the screen again, so under one nothing animates.
        // On tvOS a pushed screen didn't take focus without its animation, so there it still animates.
        if UITestFixtures.isEnabled {
            UIView.setAnimationsEnabled(false)
        }
        #endif
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(PodcastPlayer.shared)
                .environment(freshness)
                .environment(settings)
                // Words in views follow this at once. The rest of the app reads `AppLanguage`.
                .environment(\.locale, settings.locale)
                .preferredColorScheme(colorScheme)
                #if os(macOS)
            // A Mac's scene stays active behind other apps' windows.
            .onReceive(NotificationCenter.default.publisher(for: NSApplication.didResignActiveNotification)) { _ in
                Task { await freshness.appIsActive(false) }
            }
            .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
                Task { await freshness.appIsActive(true) }
            }
                #endif
        }
        .onChange(of: scenePhase) { _, phase in
            #if os(macOS)
            // It can also open, or be shown again, behind them.
            let isActive = phase == .active && NSApp.isActive
            #else
            let isActive = phase == .active
            #endif
            Task { await freshness.appIsActive(isActive) }
        }
        #if os(macOS)
        .defaultSize(width: 1120, height: 800)
        .commands { SettingsCommands(settings: settings) }
        #endif
    }

    /// Light or dark as the reader chose, or nil for the device's.
    private var colorScheme: ColorScheme? {
        #if DEBUG
        if UITestFixtures.isEnabled, ProcessInfo.processInfo.environment["UI_TEST_DARK"] == "1" { return .dark }
        #endif
        return settings.appearance.colorScheme
    }
}

#if os(iOS)
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        // Any earlier, as in the app's `init`, scaling the font leaves the app in the system's blue, not its accent color.
        TitleType.styleNavigationBars()
        return true
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        guard connectingSceneSession.role == .carTemplateApplication else {
            return UISceneConfiguration(name: "Default Configuration", sessionRole: connectingSceneSession.role)
        }
        let configuration = UISceneConfiguration(name: "CarPlay Configuration", sessionRole: connectingSceneSession.role)
        configuration.delegateClass = CarPlaySceneDelegate.self
        return configuration
    }
}
#endif
