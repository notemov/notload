#!/bin/bash
# Build a distribution image from a Tauri .app on a macOS runner.
set -euo pipefail
source_app=$1
image=$2
mode=$3
case "$mode" in
  preview) identity=-; options=(--timestamp=none) ;;
  distribution)
    : "${APPLE_SIGNING_IDENTITY:?Missing Developer ID Application identity}"
    : "${APPLE_ID:?Missing Apple account}"
    : "${APPLE_PASSWORD:?Missing app-specific password}"
    : "${APPLE_TEAM_ID:?Missing Apple team}"
    identity=$APPLE_SIGNING_IDENTITY
    [[ "$identity" == "Developer ID Application: "* ]] || exit 1
    options=(--timestamp --options runtime)
    ;;
  *) exit 2 ;;
esac

stage=$(mktemp -d)
app="$stage/notload.app"
ditto "$source_app" "$app"
ln -s /Applications "$stage/Applications"
bin="$app/Contents/Resources/resources/bin"
for tool in "$bin/ffmpeg" "$bin/yt-dlp"; do
  lipo "$tool" -verify_arch arm64 x86_64
  codesign --force --sign "$identity" "${options[@]}" "$tool"
done
lipo "$app/Contents/MacOS/notload" -verify_arch arm64 x86_64
codesign --force --sign "$identity" "${options[@]}" "$app"
codesign --verify --deep --strict "$app"
"$bin/ffmpeg" -version
"$bin/yt-dlp" --version

if [[ "$mode" == distribution ]]; then
  notarize() {
    xcrun notarytool submit "$1" --apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" \
      --password "$APPLE_PASSWORD" --wait --output-format json > "$RUNNER_TEMP/notary-$$.json"
    local status
    status=$(plutil -extract status raw "$RUNNER_TEMP/notary-$$.json")
    [[ "$status" == Accepted ]] || { echo "::error::Apple notarization status: $status"; exit 1; }
  }
  zip_path="$RUNNER_TEMP/notload-notary.zip"
  ditto -c -k --keepParent "$app" "$zip_path"
  notarize "$zip_path"
  xcrun stapler staple "$app"
  xcrun stapler validate "$app"
  spctl --assess --type execute --verbose=2 "$app"
fi

mkdir -p "$(dirname "$image")"
hdiutil create -volname notload -srcfolder "$stage" -format UDZO -fs HFS+ "$image"
if [[ "$mode" == distribution ]]; then
  codesign --sign "$identity" --timestamp "$image"
  notarize "$image"
  xcrun stapler staple "$image"
  xcrun stapler validate "$image"
  spctl --assess --type open --context context:primary-signature --verbose=2 "$image"
fi
