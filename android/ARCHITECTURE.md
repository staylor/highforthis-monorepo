# Architecture

The Android project is a four-module Gradle build sharing `applicationId = "com.highforthis"` across three installable targets:

| Module  | Type        | Target form factors                         | Min SDK | Version code |
| ------- | ----------- | ------------------------------------------- | ------- | ------------ |
| `:core` | Library     | Shared GraphQL, models, playback, fixtures  | 26      | —            |
| `:app`  | Application | Phone, Tablet (adaptive), and Android Auto  | 26      | 1            |
| `:tv`   | Application | Android TV (Compose TV, D-pad & remote)     | 26      | 2            |
| `:wear` | Application | Wear OS (Compose M3, Complication, Tile)    | 30      | 3            |

## Requests, caching, and lists

- `HighForThisClient` (`:core`) wraps Apollo Kotlin `5.2.0` with an in-memory normalized cache (`com.apollographql.cache:normalized-cache`). `HighForThisCacheKeyGenerator` keys entities by `(__typename, id)`, explicitly excluding `AppleMusicData` because its sub-object IDs are not globally unique across entities. Network reads use `doNotStore(true)` and call `writeOperation` manually only when the response contains no GraphQL errors, preventing a failed nullable field from being cached as an empty result.
- `QueryState` owns detail screen loading, visible data, and errors. A monotonic load token (`PendingLoads`) drops stale or cancelled responses. Failed refreshes keep the current data visible and surface the error.
- `CursorFeed` handles cursor pagination for Shows, Videos, Podcasts, and Posts. `Feeds` maps each GraphQL connection into items, end cursor, and optional year filters (Shows fetch 50 items per page, History fetches 100 items per page using `mostRecentYear`, and Videos/Posts/Podcasts fetch 20). Pagination is explicit (`Load More`), IDs are deduplicated across pages, repeated cursors raise `PaginationException`, and filter switches clear stale items without dropping the year list.
- `FreshnessPolicy` observes `ProcessLifecycleOwner` using `SystemClock.elapsedRealtimeNanos()` (so device sleep counts toward elapsed away time); returning to the foreground after being away clears the normalized cache and increments a generation counter that triggers screen refreshes. Screens pass the generation to `CursorFeed.load` and `QueryState.load`, which remember the one they last loaded in, so retained state that was off screen when the app came back (another tab's list, a screen lower in the back stack) refreshes the next time it is shown.

## Strings

- `:core`'s `res/values/strings.xml` holds every string for all three apps, as `apple/HighForThis/Localizable.xcstrings` does for the Apple ones, and a string that both have goes by the same name in snake case. An app's resources win over a library's, so `:wear` and `:tv` reword a string by declaring its name again in their own `strings.xml`: the watch's shorter labels, and the TV's map attribution, which spells out the link it can't open.
- R classes aren't transitive (`android.nonTransitiveRClass=true`), so a string is `com.highforthis.core.R.string.*` in every module, including one an app rewords. A module's own `R` has only its drawables and the like, and a file that needs both imports it under another name (`AppR`, `WearR`).
- `PaginationException` and `MissingDataException` carry a message for logs. `Throwable.userMessage(resources)` gives the string to show for them, and any other error's own message.
- Lint doesn't report an unused resource in a library, so `StringsTests` (`:core/src/test`) reads the modules' sources and fails when a string is no longer used, or when an app declares one that `:core` doesn't.
- Each module's `values-es/strings.xml` has its strings in Spanish, and the apps take the device's language. The repository's translation check (`shared/src/translations.ts`, see [`TRANSLATIONS.md`](../TRANSLATIONS.md)) fails when a string lacks a translation or is translated differently from the Apple apps' or the site's.
- Dates and lengths of time are written as the language has them. `DateFormats` names the fields a date shows (`"yMMMd"`), and `LocaleFormats` asks Android for the language's pattern for them and for its units, so Spanish reads "14 de junio de 2030" and "15 min". Unit tests have no Android to ask, and install `TestLocaleFormats` in its place.

## Phone and Tablet (`:app`)

- `HighForThisApp` adapts navigation to window width: phones (`<600dp`) show a 5-tab `NavigationBar` (`Shows`, `Podcast`, `Videos`, `Posts`, `History`) with a `show-stats` button in History's top bar; tablets (`>=600dp`) show a 6-tab `NavigationRail` including `Stats` directly. Each tab maintains its own typed `AppRoute` back stack.
- Show lists group by month using `VenueDay` (civil venue dates without timezone or DST drift) and display a date badge plus headliner artwork. Show detail uses the venue's advertised date/time (`DateFormats.venueScheduleLabel`) and links to artists, venue, and ticket/event URLs via Custom Tabs.
- `VenueMap` renders a zero-API-key 3×3 OpenStreetMap tile preview with a vector grid fallback and launches native Maps (`geo:`) or web Maps fallback on tap.
- `PostContent` converts Lexical `EditorState` nodes (`ElementNodeType`, `HeadingNode`, `QuoteNode`, `CodeNode`, `ListNode` with flat `entries` reconstructed into nested `ListBlock`s, `AlbumNode`, `ImageNode`, `VideoNode`) into typed `PostBlock` values. `PostArtwork` collects unique images for 1–5 tile 4:3 collages (`PostArtworkCollage`) shuffled deterministically per session seed.
- `StatsBoard` mirrors the website's ranking rules: ties share rank, the leaderboard cuts off cleanly before a tied count would exceed 20 entries while keeping the 3-slot podium, and remaining entities group into festival-poster tiers by show count.
- Coil 3 (`SingletonImageLoader.Factory` in `HighForThisApplication` and `TvApplication`) uses a 32 MB memory cache and 256 MB disk cache backed by `HighForThisClient.imageOkHttpClient()` (which sets the app `User-Agent` for OpenStreetMap tile policy compliance and stays offline during debug UI fixture runs).

## Playback and Android Auto

- `PodcastPlayer` (`:core`) is a pure, unit-testable state machine managing active episode, preparing state, elapsed/duration updates, ±15-second skips, error recovery, and cancellation tokens so stale activations cannot restart paused or stopped playback.
- `PodcastPlaybackService` (`:core`) extends Media3 `MediaLibraryService` backed by ExoPlayer (`handleAudioFocus = true`, `handleAudioBecomingNoisy = true`, 15-second seek increments) and publishes lock-screen / system media controls plus a podcast browse tree of the newest 100 episodes, paged as the browser asks. `PodcastPlayerRegistry` shares one `PodcastPlayer` instance across all app surfaces.
- `:app` renders a persistent `MiniPlayerBar` above the bottom navigation and a `NowPlayingSheet` modal with Material 3 `SliderState`, ±15s skip controls, and Stop.
- `HighForThisCarAppService` (`:app`) exposes a two-tab Android Auto `TabTemplate` (`Shows` grouped by day, tapping launches `CarContext.ACTION_NAVIGATE` driving directions; `Podcast` listing episodes, tapping starts playback on the shared `PodcastPlayerRegistry` instance). Both lists start with the soonest shows and the newest episodes, keep to the host's row limit, and end with `Load More` while another page could add a row, or `Try Again` after a failure.

## Android TV (`:tv`)

- Uses Jetpack Compose for TV (`androidx.tv:tv-material:1.1.0`) with a Leanback launcher manifest and `tv_banner.xml`. External web links, Maps intents, and the `Videos` tab are excluded.
- `HighForThisTvRoot` hosts a top `TabRow` (`Shows`, `Podcast`, `Posts`, `History`, `Stats`, plus a dynamic last `Now Playing` tab while an episode is loaded) wrapped in `Modifier.focusRestorer` pointing at the active tab so D-pad Up and focus recovery never yank focus back to tab 0.
- `TvMainActivity.onKeyDown` intercepts hardware remote `KEYCODE_MEDIA_PLAY_PAUSE`, `KEYCODE_MEDIA_PLAY`, and `KEYCODE_MEDIA_PAUSE` globally from any screen.
- Reading blocks (`TvFocusableReadingBlock`), inline History year filtering, mounted `Load More` loading states, and non-draggable progress controls with ±15s buttons keep every screen reachable and scrollable with D-pad navigation alone.

## Wear OS (`:wear`)

- Uses Wear Compose Material 3 (`1.7.2`) with pure black OLED surfaces and `#FF70B7` brand accent inside `AppScaffold` + `ScreenScaffold` + `ScalingLazyColumn`.
- `WearHomeScreen` mirrors `apple/HighForThisWatch`: a single root list with dynamic `Now Playing` at the top when an episode is loaded, followed by `Shows`, `Podcast`, `Show History`, `Posts`, and `Stats`. Rows are text-only; History uses a full-screen year picker; Venue details include an `Open in Maps` (`geo:`) button; Stats renders a compact list with an Artists/Venues subject toggle.
- `NextShowRepository` fetches `NextShowQuery` (`CachePolicy.NETWORK_ONLY`) and persists snapshots through `NextShowMemory` (`SharedPreferences`), applying 15/30/60-minute exponential failure backoff and clearing stale shows at New York midnight.
- `NextShowComplicationService` (`SHORT_TEXT` and `LONG_TEXT`) and `NextShowTileService` (ProtoLayout Material 3 `1.4.2`) both surface the next recommended show and deep-link to `highforthis://shows?id=...&title=...` (`WatchShowLink`). `HighForThisWearRoot` initializes the back stack synchronously as `[Shows(UPCOMING), ShowDetail(id, title)]` so pressing Back returns to the Upcoming Shows list.

## Testing and fixtures

- `:core/src/test` runs pure JVM unit tests (JUnit 4 + `kotlinx-coroutines-test`) covering `PendingLoads`, `QueryState`, `CursorFeed`, `FreshnessPolicy`, `ApiDates`/`VenueDay`/`DateFormats`, `ArtworkTemplate`, `PostContent`/`PostArtwork`, `StatsBoard`, `Directions`, `NextShowMemory`, `WatchShowLink`, and `PodcastPlayer`.
- Debug builds include `:core/src/debug/.../fixtures/UITestFixtures.kt`, an in-process OkHttp interceptor (`normal`, `empty`, `emptyYear`, `failOnce`, `graphqlError`, `brokenAudio`) plus an 8 kHz mono 120-second silent PCM WAV generator. Release builds compile `:core/src/release/.../fixtures/UITestFixtures.kt`, a no-op stub with zero test code or fixtures.
- Instrumented suites (`:app:NavigationTests`, `:tv:TvNavigationTests`, `:wear:WearNavigationTests`) drive the real Compose trees, Apollo response parsers, and ExoPlayer across Phone, Tablet, Android TV, and Wear OS emulators.
