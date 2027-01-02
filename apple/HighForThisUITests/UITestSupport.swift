import XCTest

extension XCTestCase {
    /// Launches the app on the fixture transport, in English and New York's time zone, answering with `scenario`.
    @MainActor
    func launchApp(
        scenario: String = "normal", arguments: [String] = [], environment: [String: String] = [:], opening url: URL? = nil
    ) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-ui-testing", "-AppleLanguages", "(en)", "-AppleLocale", "en_US"] + arguments
        app.launchEnvironment = environment.merging(["UI_TEST_SCENARIO": scenario, "TZ": "America/New_York"]) { $1 }
        if let url { app.open(url) } else { app.launch() }
        #if os(macOS)
        // On CI the Mac can launch with only the menu bar. A window's ContentView handles the test's launch URL.
        let window = app.windows.firstMatch
        if !window.waitForExistence(timeout: 2) {
            app.menuBarItems["File"].click()
            app.menuItems["New Window"].click()
            XCTAssertTrue(window.waitForExistence(timeout: 10), "New Window did not open an app window")
        }
        #endif
        return app
    }

    @MainActor
    func element(_ identifier: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: identifier).firstMatch
    }

    #if os(iOS) || os(tvOS)
    /// Whether the screen is drawn dark: a small copy of it is nearer black than white.
    @MainActor
    func isDark(_ app: XCUIApplication) -> Bool {
        let side = 16
        var pixels = [UInt8](repeating: 0, count: side * side * 4)
        guard let image = app.screenshot().image.cgImage,
            let context = CGContext(
                data: &pixels, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        else { return false }
        context.interpolationQuality = .high
        context.draw(image, in: CGRect(x: 0, y: 0, width: side, height: side))
        let light = stride(from: 0, to: pixels.count, by: 4).reduce(0) { sum, pixel in
            sum + Int(pixels[pixel]) + Int(pixels[pixel + 1]) + Int(pixels[pixel + 2])
        }
        return light / (side * side * 3) < 128
    }

    @MainActor
    func waitUntil(_ what: String, file: StaticString = #filePath, line: UInt = #line, _ condition: () -> Bool) {
        let deadline = Date.now.addingTimeInterval(10)
        while !condition() {
            guard Date.now < deadline else { return XCTFail("Waited 10 seconds until \(what)", file: file, line: line) }
            RunLoop.current.run(until: .now.addingTimeInterval(0.2))
        }
    }
    #endif

    @MainActor
    func screenshot(_ name: String, _ app: XCUIApplication) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// Audits the current screen for accessibility issues (contrast, hit regions, labels, traits, actions, hierarchy).
    /// XCTest's UIKit-based `.dynamicType` and `.textClipped` heuristics false-positive on `SwiftUI.AccessibilityNode`
    /// elements using semantic Dynamic Type styles; Dynamic Type `AccessibilityXL` layout is tested directly instead.
    ///
    /// `behindSheet` is for a sheet with some of the screen in view beside it.
    @MainActor
    func auditAccessibility(
        _ screen: String,
        in app: XCUIApplication,
        behindSheet: Bool = false,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        // A navigation bar's fade goes on up behind the status bar.
        let chromeFrames =
            app.tabBars.allElementsBoundByIndex.map(\.frame).filter { !$0.isEmpty }
            + app.navigationBars.allElementsBoundByIndex.map(\.frame).filter { !$0.isEmpty }
            .map { CGRect(x: $0.minX, y: app.frame.minY, width: $0.width, height: $0.maxY - app.frame.minY) }
            // iPhone Duo's bars go down its side, over the ends of the rows, and only their buttons say where they are. Each
            // has glass 5 points past it.
            + app.toolbars.buttons.allElementsBoundByIndex.map(\.frame).filter { !$0.isEmpty }.map { $0.insetBy(dx: -5, dy: -5) }
        #if os(macOS) || targetEnvironment(macCatalyst)
        var auditTypes = XCUIAccessibilityAuditType.all
        #else
        var auditTypes = XCUIAccessibilityAuditType.all.subtracting([.dynamicType, .textClipped])
        // On iOS 26.5 it fails small text that has the contrast it needs, such as an artist's "ARTIST".
        if #unavailable(iOS 27, tvOS 27) { auditTypes.remove(.contrast) }
        #endif
        // It finds the words of the screen under a sheet, which VoiceOver can't reach until the sheet closes.
        let screenFrame = app.frame
        var issues: [String] = []
        do {
            try app.performAccessibilityAudit(for: auditTypes) { issue in
                // MapKit's embedded Apple Maps "Legal" attribution link inside VenueMap is a system subview under 44pt.
                if issue.auditType == .hitRegion,
                    let element = issue.element,
                    element.label.localizedCaseInsensitiveContains("Legal")
                {
                    return true
                }
                // It finds the words of the screen in view behind a sheet, which VoiceOver can't reach until the sheet closes.
                // Such a finding has no element.
                if behindSheet, issue.auditType == .elementDetection, issue.element == nil { return true }
                // The button that clears a search field is the system's, 20 points wide.
                if issue.auditType == .hitRegion, issue.element?.label == "Clear text" { return true }
                // iOS 26.5 takes text that can be selected, such as a venue's address, for something to tap.
                if #unavailable(iOS 27, tvOS 27), issue.auditType == .hitRegion, issue.element?.elementType == .staticText {
                    return true
                }
                // An emoji is a picture in colors of its own, beside words that say the same. Digits count as emoji too.
                if issue.auditType == .contrast,
                    let label = issue.element?.label,
                    !label.isEmpty,
                    label.unicodeScalars.allSatisfy({ !$0.isASCII && ($0.properties.isEmoji || $0 == "\u{FE0F}" || $0 == "\u{200D}") })
                {
                    return true
                }
                // Scrolled content partially underneath translucent Liquid Glass bars is sampled through the bar overlay.
                if issue.auditType == .contrast,
                    let element = issue.element,
                    !element.frame.isEmpty,
                    chromeFrames.contains(where: { $0.intersects(element.frame) })
                {
                    return true
                }
                // What the screen's edge cuts off is measured from the part that shows, which may have none of its text.
                if issue.auditType == .contrast,
                    let element = issue.element,
                    !element.frame.isEmpty,
                    !screenFrame.contains(element.frame)
                {
                    return true
                }
                let elementInfo =
                    issue.element.map {
                        "type=\($0.elementType.rawValue) id='\($0.identifier)' label='\($0.label)' frame=\($0.frame)"
                    } ?? "nil"
                issues.append(
                    "[\(issue.auditType.rawValue)] \(issue.compactDescription) — \(issue.detailedDescription) (\(elementInfo))"
                )
                return true
            }
        } catch {
            XCTFail("Accessibility audit threw on \(screen): \(error)", file: file, line: line)
        }
        if !issues.isEmpty {
            // A test goes on to its other screens after this, so one run says what's wrong on each of them.
            let stopsAtAFailure = continueAfterFailure
            continueAfterFailure = true
            XCTFail("Accessibility audit failed on \(screen):\n" + issues.joined(separator: "\n"), file: file, line: line)
            continueAfterFailure = stopsAtAFailure
        }
    }
}
