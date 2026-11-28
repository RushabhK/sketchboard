#!/bin/sh
# Runs an end-to-end probe against the real app window with a throwaway workspace
# and config dir.  Usage: scripts/e2e.sh tests/e2e/m2.js [--dev]
set -eu
probe="$1"; shift || true
base="${E2E_BASE:-${TMPDIR:-/tmp}}"
mkdir -p "$base"
# E2E_REUSE=<dir> reruns against an earlier probe's workspace/config (relaunch tests).
tmp="${E2E_REUSE:-$(mktemp -d "$base/sb-e2e.XXXXXX")}"
cat tests/e2e/lib.js "$probe" > "$tmp/probe.js"
export SKETCHBOARD_SUPPORT_DIR="$tmp/support"
export SKETCHBOARD_DEFAULT_WORKSPACE="$tmp/Sketchboard"
export SKETCHBOARD_PROBE="$tmp/probe.js"
export SKETCHBOARD_PROBE_QUIT=1
export E2E_TMP="$tmp"
[ -n "${E2E_SETUP:-}" ] && sh -c "$E2E_SETUP"
perl -e 'alarm 120; exec @ARGV' .venv/bin/python -m sketchboard.app "$@" 2>&1 | grep -E "PROBE|ERROR|Traceback|sketchboard.ui" | cut -c1-3000
echo "workspace: $tmp"
