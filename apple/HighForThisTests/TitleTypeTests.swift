import CoreText
import SwiftUI
import Testing

@testable import HighForThis

struct TitleTypeTests {
    /// Without its file or its entry in the Info.plist, titles quietly take the system's type.
    @Test func `The app has the website's title type`() {
        let font = CTFontCreateWithName(TitleType.name as CFString, 28, nil)
        #expect(CTFontCopyPostScriptName(font) as String == TitleType.name)
    }

    #if os(macOS)
    @Test func `A long section title wraps in a narrow window`() throws {
        let header = DetailHeader(title: "Estadísticas de conciertos", opensSection: true) { EmptyView() }
        let narrow = try #require(ImageRenderer(content: header.frame(width: 320)).cgImage)
        let wide = try #require(ImageRenderer(content: header.frame(width: 800)).cgImage)
        #expect(narrow.height > wide.height)
    }
    #endif

    @Test func `A header replaced by another stays on screen when the old one disappears`() throws {
        // As in DetailIntro, put the same view value in two places.
        var ids: Set<Namespace.ID> = []
        let header = HeaderPlacement { ids.insert($0) }
        let renderer = ImageRenderer(
            content: HStack {
                header
                header
            })
        _ = try #require(renderer.cgImage)
        try #require(ids.count == 2)
        let wider = ids.removeFirst()
        let narrower = ids.removeFirst()
        let visibility = DetailHeaderVisibility()
        visibility.setVisible(true, for: wider)
        #expect(visibility.isVisible)
        visibility.setVisible(true, for: narrower)
        visibility.setVisible(false, for: wider)
        #expect(visibility.isVisible)
        visibility.setVisible(false, for: narrower)
        #expect(!visibility.isVisible)
    }

    private struct HeaderPlacement: View {
        @Namespace private var id
        let record: (Namespace.ID) -> Void

        var body: some View {
            let _ = record(id)
            Color.clear.frame(width: 1, height: 1)
        }
    }
}
