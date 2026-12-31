# High For This (Android)

The Android phone, tablet, Android Auto, Android TV and Wear OS apps for [highforthis.com](https://highforthis.com). Everything in them comes from the site's GraphQL API.

| Tab     | What it shows                                                                                                                               |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Shows   | Upcoming shows we recommend, by month. A show opens to its artists, its venue and where it's sold, and they open to their other shows       |
| Podcast | Episodes, which keep playing in the background via Media3 and from the lock screen / media notification                                     |
| Videos  | Live videos, newest first or by year, which open on YouTube                                                                                 |
| Posts   | Posts, laid out like the website with Lexical formatting, collages, albums and embedded videos                                              |
| Places  | Restaurants and bars we like on a map, by cuisine and by neighborhood                                                                       |
| History | The shows we've been to, a year at a time, starting with the most recent. On phones (`<600dp`), Shows' top bar links to it instead of a tab |
| Stats   | Who and where we've seen most, and how often, as on the website. On phones, History's top bar links to it                                   |
| Search  | Finds artists, venues, shows, videos, posts and episodes as you type. On phones, a magnifying glass in the top bar opens it                 |

A menu in the top bar of each tab's first screen has the app's settings: light or dark, and its language, each as the device has it until you choose. From Android 13 the system's settings have the app's language too.

Android Auto (`:app`) provides a three-tab Car App Library interface (`Shows` by day, opening driving directions in the car's navigation app, `Podcast` episodes playing through the shared Media3 `PodcastPlaybackService`, and `Places` by neighborhood and cuisine, opening directions too).

Android TV (`:tv`) has no web browser and can't open YouTube, so it leaves out the Videos tab, videos among what a search finds, and external links. Its `Places` have a map beside the list, and a place opens on a screen with a map of its own. Focus moves across a top `TabRow` with D-pad navigation, and Back returns to it before it leaves the app; a `Settings` tab has the app's language; while an episode is loaded, a `Now Playing` tab appears last, and the remote's hardware Play/Pause button toggles playback from any screen.

Wear OS (`:wear`) is a standalone watch app with a compact list for Shows, Podcast, Show History, Posts and Stats. It loads directly from the API, opens venues in Maps (`geo:`), and plays episodes on the watch. While an episode is loaded, `Now Playing` appears at the top of the home list. Add the **Next Show** complication or **Next Show** tile to open the next recommended show with the upcoming list one step back.

## Building

Requirements:

- JDK 21 (`JAVA_HOME` pointing at OpenJDK 21)
- Android SDK Command-Line Tools with `ANDROID_HOME` set, `platforms;android-37.2`, and `build-tools;37.0.0` (Android Studio is not required)

All three application modules (`:app`, `:tv`, `:wear`) share `applicationId = "com.highforthis"` with distinct `versionCode`s (`1`, `2`, `3`) for a single Google Play multi-form-factor listing.

From `android/`:

```sh
./gradlew :app:assembleDebug :tv:assembleDebug :wear:assembleDebug
./gradlew :app:assembleRelease :tv:assembleRelease :wear:assembleRelease
```

The app finds its servers in two Gradle properties, compiled into `:core`'s `BuildConfig`:

| Property           | Default value                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| `GRAPHQL_ENDPOINT` | `https://graphql.highforthis.com/graphql`                                                         |
| `UPLOADS_URL`      | `https://storage.googleapis.com/wonderboymusic`, the bucket where the CMS stores images and audio |

To run against another server, pass `-P` flags:

```sh
./gradlew :app:assembleDebug -PGRAPHQL_ENDPOINT=https://staging.example.com/graphql
```

## The GraphQL API

`../shared/graphql/` holds the mobile apps' operations, shared with `apple/`. Apollo Kotlin in `:core` generates `com.highforthis.api` at build time directly from `../graphql/schema.graphql` and `../shared/graphql/`. No generated Kotlin files are committed.

ESLint validates `shared/graphql/` against the schema via `pnpm lint` from the repository root. When changing operations in `shared/graphql/`, also run `pnpm codegen:ios` so `apple/HighForThisAPI` stays in sync.

## Testing

From `android/`:

```sh
./gradlew spotlessCheck                                      # ktlint formatting check (ktlint_official)
./gradlew :core:testDebugUnitTest                            # JVM unit tests (no emulator required)
./gradlew :core:lint :map:lint :app:lint :tv:lint :wear:lint # Android Lint (warnings as errors)
./gradlew :app:assembleRelease :tv:assembleRelease :wear:assembleRelease
```

Instrumented UI tests run against booted emulators (or physical devices):

```sh
./gradlew :app:connectedDebugAndroidTest    # Phone & Tablet
./gradlew :tv:connectedDebugAndroidTest     # Android TV D-pad & remote
./gradlew :wear:connectedDebugAndroidTest   # Wear OS & deep link
```

On Wear OS emulators, unplug the virtual battery before running instrumented tests (`adb shell dumpsys battery unplug`) so the charging overlay doesn't cover the app mid-run. To test Android Auto locally, install `:app` on a phone emulator with Developer Mode enabled in Android Auto and run `$ANDROID_HOME/extras/google/auto/desktop-head-unit`.

Unit tests cover loading races, cancellation, pagination, cache error handling, venue dates, artwork URLs, Lexical parsing, stats ranking, next-show persistence, deep links, playback state transitions, and whether every string is still used. UI tests use a debug-only OkHttp fixture transport and a locally generated 120-second silent WAV file (`:core/src/debug/.../fixtures/UITestFixtures.kt`), exercising Apollo's real response parser and Media3 ExoPlayer. Release builds include only a no-op stub and ship no fixture code.

## CI

`.github/workflows/android.yml` runs on pull requests, pushes to `main`, and manual dispatches whenever `android/`, `shared/graphql/`, or `graphql/schema.graphql` change. It verifies formatting (`spotlessCheck`), JVM unit tests, Android Lint across every module, warning-clean R8 Release builds for `:app`, `:tv`, and `:wear`, and emulator UI test suites on pull requests and manual runs.

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for how the modules fit together.
