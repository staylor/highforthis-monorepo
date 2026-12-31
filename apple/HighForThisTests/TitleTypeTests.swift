import CoreText
import Testing

@testable import HighForThis

struct TitleTypeTests {
    /// Without its file or its entry in the Info.plist, titles quietly take the system's type.
    @Test func `The app has the website's title type`() {
        let font = CTFontCreateWithName(TitleType.name as CFString, 28, nil)
        #expect(CTFontCopyPostScriptName(font) as String == TitleType.name)
    }
}
