#!/bin/sh
set -eu

destination=$1
shift
archive="$RUNNER_TEMP/HighForThis.xcarchive"

if [ "$destination" = 'generic/platform=iOS' ]; then
  # Both watch targets use the same wildcard development profile. Let Xcode install it once
  # before the archive asks for it from two targets in parallel on a fresh runner.
  # A target-only build needs a common products directory for its Swift packages.
  xcodebuild build -project HighForThis.xcodeproj -target HighForThisWatchWidgets \
    -configuration Release -sdk watchos SYMROOT="$RUNNER_TEMP/WatchProducts" \
    OBJROOT="$RUNNER_TEMP/WatchIntermediates" "$@"
fi

xcodebuild archive -project HighForThis.xcodeproj -scheme HighForThis \
  -destination "$destination" -archivePath "$archive" \
  -resultBundlePath "$RUNNER_TEMP/Archive.xcresult" "$@"

if [ "$destination" = 'generic/platform=iOS' ]; then
  watch="$archive/Products/Applications/HighForThis.app/Watch/HighForThisWatch.app"
  for bundle in "$watch" "$watch/PlugIns/HighForThisWatchWidgets.appex"; do
    if [ ! -s "$bundle/embedded.mobileprovision" ]; then
      echo "Missing embedded provisioning profile in $bundle" >&2
      exit 1
    fi
    codesign --verify --strict "$bundle"
  done
fi
