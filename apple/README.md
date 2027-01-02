# High For This

The iPhone, iPad, Mac, Apple TV and Apple Watch app for [highforthis.com](https://highforthis.com). Everything in it comes from the site's GraphQL API.

| Tab     | What it shows                                                                                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Shows   | Upcoming shows we recommend, by month. A show opens to its artists, its venue and where it's sold, and they open to their other shows |
| Podcast | Episodes, which keep playing in the background and from the Lock Screen                                                               |
| Videos  | Live videos, newest first or by year, which play on YouTube                                                                           |
| Posts   | Posts, laid out like the website                                                                                                      |
| Places  | Restaurants and bars we like on a map, by cuisine and by neighborhood                                                                 |
| History | The shows we've been to, a year at a time, starting with the most recent. On iPhone and narrow iPads, Shows links to it               |
| Stats   | Who and where we've seen most, and how often, as on the website. On iPhone and narrow iPads, History links to them                    |
| Search  | Finds artists, venues, shows, videos, posts and episodes as you type. On iPhone and iPad, a magnifying glass opens it                 |

A menu in the bar of each tab's first screen has the app's settings: light or dark, and its language, each as the device has it until you choose. A Mac has them under View in its menu bar too, and Apple TV in a Settings tab.

Apple TV has no web browser and can't open YouTube or Maps, so it leaves out the Videos tab and links to websites, and a place opens on a screen with its own map. While an episode is loaded, a Now Playing tab holds the player, and the remote's Play/Pause button controls it.

In CarPlay, the app lists the recommended shows, by day, which open directions to their venues in Maps, the podcast episodes, which play in Now Playing, and the places by neighborhood and cuisine, which open directions too. CarPlay needs the CarPlay audio entitlement (`com.apple.developer.carplay-audio`) on the app ID.

On iPhone, iPad and Mac, a link to a page of the website that the app has a screen for opens the app on that screen. The website lists those pages for the app's ID at `/.well-known/apple-app-site-association`, and the app claims them with the associated domain `applinks:highforthis.com`. Any other page, such as one video's, stays in the browser. A Mac build needs a provisioning profile to carry that entitlement, and the tests sign without one, so a Mac build has it in Release alone.

Apple Watch has a compact list for Shows, Podcast, History, Posts and Stats. It loads directly from the API, opens venues in Maps, and plays episodes on the watch. While an episode is loaded, Now Playing appears at the top of the home list. Add the **Next Show** complication to a watch face or the Smart Stack to open the next recommended show.

## Building

Requirements: Xcode 26 or later. Releases build with Xcode 27.2.

The app deploys to iOS 26.0, macOS 26.0, tvOS 26.0 and watchOS 26.0, so it runs on the 26 and 27 releases.

1. Open `HighForThis.xcodeproj`. The `HighForThis` scheme builds the iPhone, iPad, Mac and Apple TV app. The iPhone app embeds the watch app. To run directly on Apple Watch or its simulator, select the `HighForThisWatch` scheme.
2. Choose a run destination and run. Signing uses team `LQR2VDPY65`.

The app finds its servers in three build settings, which reach the code through Info.plist:

| Setting            | Value                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| `GRAPHQL_ENDPOINT` | `https://graphql.highforthis.com/graphql`                                                         |
| `UPLOADS_URL`      | `https://storage.googleapis.com/wonderboymusic`, the bucket where the CMS stores images and audio |
| `SITE_URL`         | `https://highforthis.com`, which sends the watch JPEGs of WebP and AVIF pictures                  |

To run the app against another server, override them, for example `xcodebuild … GRAPHQL_ENDPOINT=https://staging.example.com/graphql`.

## The GraphQL API

`../shared/graphql/` holds the apps' operations. `HighForThisAPI` is the Swift package Apollo iOS generates from them and `../graphql/schema.graphql`, with the queries, the schema's types and test mocks. From the repository root:

```sh
pnpm codegen:ios   # regenerate HighForThisAPI from the committed schema
pnpm codegen       # build the schema from graphql/src/schema and regenerate the TypeScript and Swift types
```

`scripts/generate-api.sh` downloads a pinned, checksum-verified Apollo iOS CLI into `.cache/` and installs it atomically. To upgrade Apollo, update `APOLLO_IOS_VERSION`, the archive's SHA-256, and the exact package version in `HighForThis.xcodeproj`, then regenerate. The generated `Package.swift` also pins that exact runtime version. Don't edit `HighForThisAPI` by hand; CI regenerates it and fails on any difference. The exception is `SchemaConfiguration.swift`, which codegen writes once and leaves alone: it gives every object its `id` as a cache key.

ESLint checks the operations against the schema, with `pnpm lint` from the repository root.

## Testing

```sh
xcodebuild test -project HighForThis.xcodeproj -scheme HighForThis \
  -destination 'platform=macOS' -only-testing:HighForThisTests              # unit tests, without a simulator
xcodebuild test -project HighForThis.xcodeproj -scheme HighForThis \
  -destination 'platform=macOS'                                            # unit and Mac UI tests
xcodebuild test -project HighForThis.xcodeproj -scheme HighForThis \
  -destination 'platform=iOS Simulator,name=iPhone 18 Pro'                  # unit and UI tests
xcodebuild test -project HighForThis.xcodeproj -scheme HighForThis \
  -destination 'platform=tvOS Simulator,name=Apple TV 4K (3rd generation)'  # unit and Apple TV UI tests
xcodebuild test -project HighForThis.xcodeproj -scheme HighForThisWatch \
  -destination 'platform=watchOS Simulator,name=Apple Watch Series 12 (42mm)'
swift format lint --recursive --strict HighForThis HighForThisWatch HighForThisWatchWidgets HighForThisTests HighForThisUITests
```

Unit tests use Swift Testing and generated Apollo mocks. UI tests use a debug-only GraphQL transport and locally generated audio, not production content. They cover navigation, paging, empty states, retry, playback failures, the persistent player, dark appearance and accessibility text on iPhone and iPad, and drive the Apple TV app with the Siri Remote. The fixture transport still exercises Apollo's real response parser, and playback uses AVPlayer. Release builds contain no test fixtures. Map tiles may download, but tests do not depend on their availability.

Layouts can differ on 26 and 27, so run the UI tests on both:

```sh
xcodebuild -downloadPlatform iOS -buildVersion 23F77    # the iOS 26.5 simulator, once
xcodebuild -downloadPlatform tvOS -buildVersion 23L470  # and tvOS 26.5's
xcodebuild test -project HighForThis.xcodeproj -scheme HighForThis \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5'
```

A pull request that changes the app gets one Mac job in [`apple.yml`](../.github/workflows/apple.yml). It checks that `HighForThisAPI` matches the operations and schema, checks Swift formatting and runs the unit tests on both Mac and iPad. A compiler warning fails it. The job aims for 15–20 minutes once GitHub finds a Mac.

The Mac also runs its UI tests when the shared app, project, GraphQL client or operations, Mac UI tests or their helpers change. On iPad, three UI tests cover navigating from a show to its artist and venue, opening a place from search, and keeping the player available across tabs. The workflow lists the tests under `only-testing`, one identifier per line. To check the same job by hand, run “Apple” on a branch other than `main`.

In a stack of pull requests, only the top one is tested, because it has the changes of all those below it. The others pass straight away, so look at the top one before merging any of them. A pull request counts as below another when the other is open on its branch and starts from its latest commit, so push the whole stack after changing a lower one. After closing the top one without merging it, run the workflow again on the next.

[`apple-full.yml`](../.github/workflows/apple-full.yml) ("Apple full tests") runs the full suites on iPad, iPhone, iPhone Duo, Apple TV and Apple Watch, and makes release archives with Xcode 26. It runs every night on `main` when the app has changed, and a failure opens an issue. Run it by hand on a branch whose changes need it before they're merged. By hand it also makes unsigned archives for iOS, macOS and tvOS with Xcode 27.2, tests iOS and tvOS 26.5, and runs a player regression test on the minimum iOS 26.0, whose simulator often hangs while booting. GitHub's `xcode-27` runner image `20261119.0378` breaks simulators of downloaded runtimes, so those older ones stay out of the nightly run until GitHub ships a fixed image.

`.github/workflows/apple-follow-up.yml` runs a job again, up to three times, when GitHub never found a Mac for it: at once, then after 45 minutes, then after two hours.

On simulators, the tests run on the simulator the job booted, with parallel testing off, since xcodebuild would otherwise run them on a clone that boots cold. A failed test is retried up to twice, on its own in a new xcodebuild, because CI simulators sometimes time out reading the UI or fail to quit the app; a test that hangs is killed after 5 minutes and retried the same way. xcodebuild's own retries ran every test again to retry one that hung. When xcodebuild fails for any reason other than a failed build or test, the simulator is erased and the tests run once more.

## Releasing

Every push to `main` that changes the app or its GraphQL operations uploads iOS, tvOS and macOS builds, in that order, from one job. It archives each with Xcode 27.2 and uploads it if the signed archive has no warnings. Apple's servers sign the upload and sometimes fail to, so a failed one is tried once more. A push that changes only tests or documentation uploads nothing, and the tests don't run again on `main`. To upload without such a change, run the Apple workflow manually on `main`.

- The `testflight` environment deploys only from `main`. It stores `ASC_KEY`, `ASC_KEY_ID` and `ASC_ISSUER_ID` for an App Store Connect team API key, plus `DEVELOPMENT_CERTIFICATE` (a base64 `.p12`) and `DEVELOPMENT_CERTIFICATE_PASSWORD`.
- The development certificate expires on 2027-10-26. To renew it, export a new Apple Development identity as a password-protected `.p12` and replace both certificate secrets.
- Archives are signed for development and exported with cloud-managed distribution certificates. Before the iOS archive, CI builds the watch complication on its own to install the development profile it shares with the watch app. CI verifies both embedded signatures before upload. Xcode assigns the next build number, so a release bumps the project’s shared `MARKETING_VERSION`.

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for how the code fits together.
