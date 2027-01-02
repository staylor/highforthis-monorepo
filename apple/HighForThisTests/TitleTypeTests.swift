import CoreText
import Foundation
import Testing

@testable import HighForThis

struct TitleTypeTests {
    /// Without its file or its entry in the Info.plist, titles quietly take the system's type.
    @Test func `The app has the website's title type`() {
        let font = CTFontCreateWithName(TitleType.name as CFString, 28, nil)
        #expect(CTFontCopyPostScriptName(font) as String == TitleType.name)
    }

    @Test func `A header replaced by another stays on screen when the old one disappears`() {
        let visibility = DetailHeaderVisibility()
        let wider = UUID()
        let narrower = UUID()
        visibility.setVisible(true, for: wider)
        #expect(visibility.isVisible)
        visibility.setVisible(true, for: narrower)
        visibility.setVisible(false, for: wider)
        #expect(visibility.isVisible)
        visibility.setVisible(false, for: narrower)
        #expect(!visibility.isVisible)
    }
}
