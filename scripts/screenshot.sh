#!/bin/sh
# Regenerates docs/images/sketchboard.png (the README screenshot) from the real app window,
# using a throwaway workspace with sample folders.
set -eu
cd "$(dirname "$0")/.."
export E2E_SETUP='W="$SKETCHBOARD_DEFAULT_WORKSPACE"
mkdir -p "$W/platform" "$W/payments" "$W/data" "$W/templates"
E="{\"type\":\"excalidraw\",\"version\":2,\"source\":\"sketchboard\",\"elements\":[],\"appState\":{},\"files\":{}}"
for f in "platform/Overview" "platform/Event pipeline" "payments/Checkout flow" "payments/Refunds" "data/Warehouse ingestion" "templates/Design doc"; do
  echo "$E" > "$W/$f.excalidraw"
done'
out="$(./scripts/e2e.sh tests/e2e/screenshot.js)"
echo "$out" | grep "PROBE RESULT"
dir="$(echo "$out" | sed -n 's/^workspace: //p')"
mkdir -p docs/images
cp "$dir/sketchboard.png" docs/images/sketchboard.png
echo "Updated docs/images/sketchboard.png"
