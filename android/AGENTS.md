# AGENTS.md

Guidance for coding agents working in `android/`. Read [`README.md`](README.md) for setup, building, and testing, and [`ARCHITECTURE.md`](ARCHITECTURE.md) for how the modules fit together.

## Android skills

Use Google's skills for the tasks below. Check current APIs and library versions with `android docs search` or [Android Developers](https://developer.android.com/) before changing dependencies or adopting new APIs.

- [`android-cli`](../.agents/skills/android-cli/SKILL.md) for documentation, SDKs, emulators and inspecting the running app.
- [`adaptive`](../.agents/skills/adaptive/SKILL.md) for responsive layouts, navigation and state across window changes.
- [`edge-to-edge`](../.agents/skills/edge-to-edge/SKILL.md) for system bars, keyboard insets and cutouts.
- [`wear-compose-m3`](../.agents/skills/wear-compose-m3/SKILL.md) for Wear OS screens and Material 3 components.
- [`jetpack-compose-performance`](../.agents/skills/jetpack-compose-performance/SKILL.md) for recompositions and dropped frames.
- [`anr-audit-and-fix`](../.agents/skills/anr-audit-and-fix/SKILL.md) for main-thread blocking and ANR reports.
- [`r8-analyzer`](../.agents/skills/r8-analyzer/SKILL.md) for release shrinking and keep rules.
- [`testing-setup`](../.agents/skills/testing-setup/SKILL.md) for test infrastructure and coverage planning.

## Commands

Run Gradle commands from `android/` with JDK 21 (`JAVA_HOME`) and `ANDROID_HOME` configured:

```bash
# Formatting (Spotless + ktlint)
./gradlew spotlessCheck
./gradlew spotlessApply

# Unit tests (JVM, no emulator needed)
./gradlew :core:testDebugUnitTest

# Android Lint across all modules (warnings as errors)
./gradlew :core:lint :map:lint :app:lint :tv:lint :wear:lint

# Debug & Release APKs (R8 + resource shrinking)
./gradlew :app:assembleDebug :tv:assembleDebug :wear:assembleDebug
./gradlew :app:assembleRelease :tv:assembleRelease :wear:assembleRelease

# Instrumented UI tests (with matching emulator booted and animations disabled)
./gradlew :app:connectedDebugAndroidTest    # Phone / Tablet
./gradlew :tv:connectedDebugAndroidTest     # Android TV
./gradlew :wear:connectedDebugAndroidTest   # Wear OS (run `adb shell dumpsys battery unplug` first)
```

When changing GraphQL operations in `../shared/graphql/`, also run from the repository root:

```bash
pnpm lint          # validates shared/graphql/*.graphql against graphql/schema.graphql
pnpm codegen:ios   # keeps apple/HighForThisAPI in sync
```

## Rules

- **Pin exact dependency versions** in `android/gradle/libs.versions.toml`. Never use `+`, `^`, or `~` version ranges.
- **Zero warnings across every module**: Kotlin compiles with `allWarningsAsErrors = true` and Android Lint enforces `warningsAsErrors = true` and `abortOnError = true`. Verify both Debug and Release builds before finishing.
- **AGP 9 built-in Kotlin**: Do not apply `org.jetbrains.kotlin.android`; AGP 9 provides Kotlin support directly. Keep `JavaVersion.VERSION_17` in `compileOptions` to match the root `JvmTarget.JVM_17` configuration in `android/build.gradle.kts`.
- **Formatting**: Run `./gradlew spotlessApply spotlessCheck` after editing Kotlin or `.gradle.kts` files. Keep `"ktlint_code_style" to "ktlint_official"` in `android/build.gradle.kts`, with imports in plain alphabetical order (`"ij_kotlin_imports_layout" to "*"`).
- **Compose best practices**:
  - Use `LocalLocale.current.platformLocale` instead of `Locale.getDefault()` inside `@Composable` functions.
  - Use `mutableIntStateOf` / `mutableFloatStateOf` instead of boxed `mutableStateOf(0)` primitives.
  - Put `modifier: Modifier = Modifier` as the first optional parameter on every `@Composable` function.
  - Avoid unused expression return values (e.g., use `try { ... } catch (_: Throwable) {}` instead of discarding `runCatching { ... }`).
- **Strings**: Every `strings.xml` is generated. Add a string to `shared/strings/catalog.json`, in every language and in the words of [`TRANSLATIONS.md`](../TRANSLATIONS.md), and run `pnpm strings` from the repository's root: `showHistoryTitle` there is `R.string.show_history_title` here. Read it through `com.highforthis.core.R`. An app's own wording for a string is the catalog entry's `reword`.
- **Language**: The reader can choose the app's language in the app. A new activity overrides `attachBaseContext` with `super.attachBaseContext(AppLanguage.attach(newBase))`, as `MainActivity` does, or it stays in the device's language before Android 13.
- **Dates and durations**: Format a date through `DateFormats` and a length of time through `formatDuration`, with the screen's locale: never write a pattern such as `"MMM d"` or a unit such as `"min"` in code.
- **Networking & lists**: Detail screens load through `QueryState`; paginated lists use `CursorFeed` and `Feeds`. Never cache GraphQL responses that contain errors, never drop refresh errors silently, and never truncate paginated lists without exposing `Load More`.
- **Debug-only fixtures**: Keep `UITestFixtures` and launch-option test hooks strictly in `src/debug/` with no-op counterparts in `src/release/` so Release APKs contain zero test code.
- **Form-factor rules**:
  - `:app` adapts `<600dp` (5-tab `NavigationBar`, with a `show-history` button on Shows and a `show-stats` button on History) to `>=600dp` (7-tab `NavigationRail`, with Search as an 8th tab from 560dp high and an `open-search` button where there's no tab), and from 840dp wide and 480dp high shows Shows, Podcast, Posts, History and Search beside what they opened. A UI test can find a row, a list or `load-more` twice there, and a detail screen without a `back-button`: use `topScreensList()` and `goBack()`. Keep Android Auto's `HighForThisCarAppService` wired to `PodcastPlayerRegistry`.
  - `:tv` excludes Videos, Maps intents, and external web links. Every scrollable section and reading block must be D-pad focusable, `TabRow` must keep `Modifier.focusRestorer`, and in-place loading states (`Load More`, History year switch) must stay mounted so focus does not jump back to the tab bar. A detail screen names its first block, and every row that opens another screen names itself, with `Modifier.tvFocusRow`, so that something is focused when a screen opens and after Back. A text field opens the keyboard when it's selected, not when focus passes through it (`TvSearchBox`).
  - `:wear` excludes Videos and external web links, keeps list rows text-only, and initializes `highforthis://shows?id=...` deep links with `ShowDetail` stacked above `Shows(UPCOMING)`.
- **Test coverage**: Add unit tests in `:core/src/test` for pure logic and UI tests in `:app`, `:tv`, or `:wear` `androidTest` for navigation or interaction changes, using debug fixtures rather than production endpoints.
