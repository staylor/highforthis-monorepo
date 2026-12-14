import XCTest

extension XCTestCase {
    /// Launches the app on the fixture transport, in English and New York's time zone, answering with `scenario`.
    @MainActor
    func launchApp(scenario: String = "normal", arguments: [String] = [], environment: [String: String] = [:]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-ui-testing", "-AppleLanguages", "(en)", "-AppleLocale", "en_US"] + arguments
        app.launchEnvironment = environment.merging(["UI_TEST_SCENARIO": scenario, "TZ": "America/New_York"]) { $1 }
        app.launch()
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
}
