#!/bin/bash
set -euo pipefail
mount=$(mktemp -d)
hdiutil attach "$1" -nobrowse -readonly -mountpoint "$mount"
trap 'hdiutil detach "$mount" -force || true' EXIT
app="$mount/notload.app"
codesign --verify --deep --strict "$app"
if [[ "$2" == distribution ]]; then
  xcrun stapler validate "$app"
  spctl --assess --type execute --verbose=2 "$app"
fi
work=$(mktemp -d)
cd "$work"
bin="$app/Contents/Resources/resources/bin"
"$bin/ffmpeg" -v error -f lavfi -i color=size=320x240:rate=15 -t 1 -c:v mpeg4 test.mp4
"$bin/yt-dlp" --ignore-config --enable-file-urls --dump-single-json "file://$work/test.mp4" > info.json
"$bin/yt-dlp" --ignore-config --enable-file-urls --ffmpeg-location "$bin" \
  -P "$work/output" -P "temp:$work/partial" -o 'saved.%(ext)s' "file://$work/test.mp4"
cmp test.mp4 output/saved.mp4
"$app/Contents/MacOS/notload" &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; hdiutil detach "$mount" -force || true' EXIT
sleep 6
kill -0 "$pid"
swift -e 'import CoreGraphics
let pid = Int(CommandLine.arguments[1])!
let windows = CGWindowListCopyWindowInfo(.optionOnScreenOnly, kCGNullWindowID) as! [[String:Any]]
guard windows.contains(where: { ($0["kCGWindowOwnerPID"] as? Int) == pid && ($0["kCGWindowLayer"] as? Int) == 0 }) else { fatalError("Missing notload window") }' "$pid"
