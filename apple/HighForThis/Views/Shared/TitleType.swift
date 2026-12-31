import SwiftUI

/// The website's title type, Bungee Shade, which its logo is set in and its sections open with. It's drawn in capitals
/// alone, so its text needs none made for it. The watch, whose titles are too small for it, doesn't have it.
nonisolated enum TitleType {
    static let name = "BungeeShade-Regular"

    #if os(iOS) || os(tvOS)
    /// Sets the bar's title of each tab's first screen in it. The bar's small titles, such as an artist's name, stay
    /// in the system's type.
    @MainActor static func styleNavigationBars() {
        let bar = UINavigationBar.appearance()
        #if os(tvOS)
        // Apple TV has no large titles, and its detail screens have none in the bar. The bar's own gray is too faint for
        // the type's thin outlines.
        if let font = UIFont(name: name, size: 57) { bar.titleTextAttributes = [.font: font, .foregroundColor: UIColor.label] }
        #else
        if let font = UIFont(name: name, size: 32) {
            bar.largeTitleTextAttributes = [.font: UIFontMetrics(forTextStyle: .largeTitle).scaledFont(for: font)]
        }
        #endif
    }
    #endif
}

extension Font {
    /// The title of a page that opens a section, in the website's title type.
    static var sectionTitle: Font {
        #if os(watchOS)
        .title3.bold()
        #else
        .custom(TitleType.name, size: .readable(28), relativeTo: .title)
        #endif
    }
}
