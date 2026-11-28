#!/bin/sh
# Builds dist/Sketchboard.dmg with the app and an /Applications shortcut (drag to install).
set -eu
cd "$(dirname "$0")/.."
app="dist/Sketchboard.app"
[ -d "$app" ] || { echo "missing $app (run make package)"; exit 1; }
stage="build/dmg"
rm -rf "$stage" dist/Sketchboard.dmg
mkdir -p "$stage"
cp -R "$app" "$stage/"
ln -s /Applications "$stage/Applications"
hdiutil create -volname "Sketchboard" -srcfolder "$stage" -ov -format UDZO -fs HFS+ dist/Sketchboard.dmg >/dev/null
rm -rf "$stage"
echo "Built dist/Sketchboard.dmg"
