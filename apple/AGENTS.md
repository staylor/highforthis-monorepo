# AGENTS.md

Guidance for coding agents working in `apple/`. Read [`README.md`](README.md) for building and code generation, and [`ARCHITECTURE.md`](ARCHITECTURE.md) for how the code fits together.

## Apple skills

Use the matching Xcode skill in `../.agents/skills/<name>/SKILL.md`. If missing, run `pnpm skills:refresh apple` from the repository root with Xcode 27 selected. When Xcode's export is unavailable, use [Apple Developer Documentation](https://developer.apple.com/documentation/) directly.

- `swiftui-specialist` for writing, reviewing and tuning SwiftUI views.
- `swiftui-whats-new-27` for SDK 27 APIs and migration issues. Check availability and keep the Xcode 26 build and OS 26 fallback working.
- `app-resizability` for window resizing, multitasking and adaptive layouts.
- `modernize-tests` for Swift Testing patterns and XCTest migrations.
- `xctrace` for profiling with Instruments and interpreting traces.

## Commands

```bash
# Unit tests on the Mac. Omit -only-testing to include the Mac UI tests.
xcodebuild test -project HighForThis.xcodeproj -scheme HighForThis -destination 'platform=macOS' -only-testing:HighForThisTests \
  CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM=

# Builds
xcodebuild build -project HighForThis.xcodeproj -scheme HighForThis -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO
xcodebuild build -project HighForThis.xcodeproj -scheme HighForThis -destination 'generic/platform=macOS' CODE_SIGNING_ALLOWED=NO
xcodebuild build -project HighForThis.xcodeproj -scheme HighForThis -destination 'generic/platform=tvOS Simulator' CODE_SIGNING_ALLOWED=NO

# Unit and UI tests on an iPhone simulator
xcodebuild test -project HighForThis.xcodeproj -scheme HighForThis -destination 'platform=iOS Simulator,name=iPhone 18 Pro' \
  CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM=

# Unit and UI tests on an Apple TV simulator
xcodebuild test -project HighForThis.xcodeproj -scheme HighForThis -destination 'platform=tvOS Simulator,name=Apple TV 4K (3rd generation)' \
  CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM=

# Regenerate HighForThisAPI after changing shared/graphql/, from the repository root
pnpm codegen:ios

# Apple Watch UI tests, including the watch-face complication link
xcodebuild test -project HighForThis.xcodeproj -scheme HighForThisWatch -destination 'platform=watchOS Simulator,name=Apple Watch Series 12 (42mm)' \
  CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM=

# Formatting
swift format lint --recursive --strict HighForThis HighForThisWatch HighForThisWatchWidgets HighForThisTests HighForThisUITests
```

## Rules

- Keep iOS, macOS, tvOS and watchOS building without warnings. CI fails on any, but a pull request builds only for the Mac and iPad, so build for Apple TV and Apple Watch yourself: a warning there stops that platform's TestFlight upload after the merge. TestFlight uploads only from `main`; never expose signing secrets to pull-request jobs.
- Deploy to 26.0, and keep building with Xcode 26 as well as 27. An API that's new in 27 goes behind `if #available`, with a fallback for 26. Check layout changes on both. CI runs the UI tests on 27 alone. While the runner image breaks older simulators, the 26.5 tests run only when the "Apple full tests" workflow is run by hand, so run it on your branch after a layout change, or run them on 26.5 simulators here.
- A unit test's name is a sentence in backticks, such as `` @Test func `A venue says where it is`() ``, and a check repeated over values is one test with `arguments:`. UI tests use XCTest.
- Xcode 26's Swift 6.2 makes extensions of the generated types, and the string catalog's symbols, main-actor isolated where 6.4 doesn't: mark extensions that pure code uses `nonisolated`.
- Detail screens fetch through `QueryView` / `QueryState`; lists use `CursorFeed` and `FeedList`. Loaders are injectable. Never publish a cancelled or superseded response, silently discard a refresh error, or truncate a connection without exposing pagination.
- Put logic that doesn't need SwiftUI in `Models/`, `nonisolated` when it's pure, and test it with Swift Testing, building fixtures from `HighForThisAPITestMocks`.
- Swift 6 with main-actor default isolation: callbacks from system frameworks that may arrive on other threads are `@Sendable` and hop to the main actor. Use `@Observable`, `os.Logger` and async APIs, not `ObservableObject`, `print` or completion handlers.
- `Localizable.xcstrings` is generated: don't edit it, in Xcode or by hand. Add a string to `shared/strings/catalog.json` under a symbolic key, in every language and in the words of [`TRANSLATIONS.md`](../TRANSLATIONS.md), run `pnpm strings` from the repository's root, and use the symbol Xcode generates for it. Format dates through `DateFormats`, which orders them as the language does. The reader can choose the app's language in the app, so look a string up outside a view with `String(inAppLanguage:)`, not `String(localized:)`, and give a number its locale from `AppLanguage`.
- Don't edit `HighForThisAPI` by hand, apart from `SchemaConfiguration.swift`. Change the operations in `shared/graphql/` and run `pnpm codegen:ios`; `pnpm lint` checks them against the schema.
- Push a route with `RouteLink`, set a row's words with `RowLabel`, and open a detail screen with a `DetailHeader` and `detailTitle(_:)`, so every list and screen reads the same way.
- Head a group of rows in a list with `HeadedRows` and a `SectionHeading`, not a `Section` with a header: a Mac draws that header as a thin gray bar with a line under it. `HeadedRows` still uses a section on Apple TV, where a heading in a row of its own would keep Up from leaving the list, and on Apple Watch. Under another heading, set the smaller one in `eyebrowStyle()`, as `ShowMonthSections` does.
- A Mac draws its screens as cards on a page, as the website does, not as the system's lists. Set a screen's rows in a `PageList`, rows of the same kind in a `RowGrid`, a tab's title with `PageTitle` and `pageTitle(_:)`, type with `.font(.app(.body))` rather than `.font(.body)`, and a button on the page with `pillButton()`. Each is its platform's own everywhere else. What only a Mac draws goes in `MacStyle`. Check a change in a small window, a wide one, and dark mode.
- Give new list rows an accessibility identifier and add a UI test for new navigation. UI tests use `-ui-testing` and the debug-only fixture transport, never production data. Keep fixture code under `#if DEBUG`.
- tvOS has no web browser, Maps app, `Slider`, text selection or list separators: use `WebLink`, `selectableText()` and `listRowSeparatorHidden()`, and keep platform branches small. The remote only moves focus, so text a reader scrolls through takes focus (`focusableForReading()`) and every control must be reachable. Drive Apple TV UI tests with `XCUIRemote` in `TVNavigationTests`; list rows take focus as cells.
- On tvOS a focused link's highlight reaches 19 points above and below it and 34 to either side. A `List` leaves room for that, but a `ScrollView` or a stack doesn't, so space the links there with `.aroundLinks(_:onTV:)`. Up and Down skip a line that has no link straight ahead, so make the line as wide as the screen's content and give it `focusSectionOnTV()`. Check both with the remote, as `ShowStats` needed.
- A pull request runs Mac UI tests for changes to the shared app, project, GraphQL operations or client, Mac UI tests or their helpers. On iPad it runs the three UI tests listed in `.github/workflows/apple.yml`. The full iPad suite, iPhone, iPhone Duo, Apple TV and Apple Watch wait for the nightly run, so run the tests your change affects before opening a pull request.
- Test layout on iPhone, iPad and Apple TV, with accessibility text sizes and dark mode. Use native Liquid Glass for controls, not as a background for reading content. The optional tab accessory API requires iOS 26.1; keep the 26.0 fallback, which CI tests only when the "Apple full tests" workflow is run by hand, so after changing the player, run it on your branch.
