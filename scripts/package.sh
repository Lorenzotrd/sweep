#!/bin/sh
# Builds dist/Sweep.app for this Mac. The previous one is replaced only once the new one is ready.
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
stage=$(mktemp -d "$PWD/dist/.sweep.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
app="$stage/Sweep.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$stage/Sweep.iconset"
cp packaging/Info.plist "$app/Contents/Info.plist"
plutil -lint "$app/Contents/Info.plist"
cp packaging/Licences.txt "$app/Contents/Resources/Licences.txt"

BLOOD_CPU=generic MACOSX_DEPLOYMENT_TARGET=15.0 blood build propre.main --release --target macos-arm64 -o "$app/Contents/MacOS/Sweep"

for size in 16 32 128 256 512; do
    sips -z "$size" "$size" packaging/icon.png --out "$stage/Sweep.iconset/icon_${size}x${size}.png" >/dev/null
    double=$((size * 2))
    sips -z "$double" "$double" packaging/icon.png --out "$stage/Sweep.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$stage/Sweep.iconset" -o "$app/Contents/Resources/Sweep.icns"

# The hardened runtime keeps other programs from loading code into Sweep and borrowing the access it was given.
codesign --force --options runtime --sign - "$app"
codesign --verify --strict "$app"
if [ -e dist/Sweep.app ]; then mv dist/Sweep.app "$stage/previous.app"; fi
mv "$app" dist/Sweep.app
# What the web site gives out.
ditto -c -k --norsrc --keepParent dist/Sweep.app "$stage/Sweep.zip"
mv "$stage/Sweep.zip" site/files/Sweep.zip
echo "$PWD/dist/Sweep.app"
