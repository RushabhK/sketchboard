# Sketchboard

A local-first macOS whiteboard for architecture diagrams. It embeds the official
[Excalidraw](https://github.com/excalidraw/excalidraw) editor in a native
window. Every diagram is a plain `.excalidraw` file in a folder you choose. There's no
cloud, no account, no telemetry, and no network access at runtime.

## How it works

```
┌──────────── Sketchboard.app (one process, no open ports) ────────────┐
│ Python 3.13: main thread runs the Cocoa loop (pywebview)             │
│   app.py   window, native NSMenu, Finder "open file" events          │
│   api.py   js_api: the only surface the UI can call                  │
│   workspace.py  tree, create/rename/move, send2trash, watchdog       │
│   storage.py    atomic writes + path guard (all paths stay inside)   │
│   export.py     PNG/JPEG (Pillow), SVG, PDF (svglib + reportlab)     │
│   config.py     ~/Library/Application Support/Sketchboard/           │
│        ▲  window.pywebview.api.method(...) → Promise                 │
│        │  window.evaluate_js("window.__sb.emit(event, payload)")     │
│ WKWebView ▼                                                           │
│   React + TypeScript (Vite): bridge.ts (typed), sidebar, tabs,       │
│   toolbar, <Excalidraw/> with fonts bundled locally                  │
└───────────────────────────────────────────────────────────────────────┘
```

The UI calls Python through `window.pywebview.api.*`. Python pushes events back
(file changes on disk, menu clicks, files opened from Finder, flush-before-quit) with
`evaluate_js`. The production UI loads from `file://`, so no HTTP server runs. A strict
Content-Security-Policy blocks any network request, which also stops Excalidraw's
CDN font fallback from firing.

```
backend/sketchboard/   Python app (app, api, workspace, storage, export, config, menu)
frontend/              React app (src/bridge.ts, App.tsx, components/, docs.ts, exporter.ts …)
tests/                 pytest suite; tests/e2e/ probes that drive the real app window
packaging/             py2app setup, icon generator, dmg script
scripts/e2e.sh         runs an end-to-end probe with a throwaway workspace and config
```

## Requirements

- Apple Silicon Mac with macOS 13 or later
- Xcode Command Line Tools (`xcode-select --install`)
- [uv](https://docs.astral.sh/uv/) (`brew install uv`)
- Node 20 or later (built and tested with Node 26, using npm)
- Python 3.13 in `.venv/` (already present; `uv sync` installs into it)

## Development

```sh
make setup      # uv sync (into .venv) + npm ci
make dev        # Vite dev server with hot reload + the app window pointed at it
make run        # build the UI, then run the app against frontend/dist (like the release)
make test       # pytest
make check      # ruff + mypy (strict) + tsc (strict) + pytest
make e2e        # end-to-end probes against the real window (see below)
```

`make dev` turns on the Web Inspector (right-click → Inspect Element). UI errors and
`console.error` output are forwarded to the terminal.

### End-to-end probes

`scripts/e2e.sh tests/e2e/m3.js` launches the real app with a temporary workspace and
config dir. It runs the probe script inside the page and prints `PROBE RESULT`. Probes
drive the UI, check files on disk, post real key events through AppKit (to test the menu
shortcuts), and save window snapshots. The probe-only hooks (`debug_*` in `api.py`) do
nothing unless `SKETCHBOARD_PROBE` is set. Set `E2E_APP=dist/Sketchboard.app/Contents/MacOS/Sketchboard`
to test the packaged app.

## Build a release app

```sh
make package    # → dist/Sketchboard.app and dist/Sketchboard.dmg
```

To install, open `dist/Sketchboard.dmg` and drag **Sketchboard** onto **Applications**
(or run `cp -R dist/Sketchboard.app /Applications/`).

**Gatekeeper:** the app is unsigned. A copy you built yourself has no quarantine flag,
so it usually opens normally. If macOS blocks it (for example, after you copy the dmg to
another Mac), use one of these:

- **macOS 14 and earlier:** in Finder, right-click (or Control-click) Sketchboard in
  Applications, choose **Open**, then click **Open** in the dialog. You only need to do
  this once.
- **macOS 15 and later:** the right-click → Open bypass was removed. Try to open the app
  once, then go to **System Settings → Privacy & Security** and click **Open Anyway**.
- **Or from Terminal:** `xattr -dr com.apple.quarantine /Applications/Sketchboard.app`

After it's installed, double-clicking any `.excalidraw` file opens it in Sketchboard.
Files outside the workspace are copied into it first. If Finder still picks another app,
use **Get Info → Open with → Sketchboard → Change All**.

## Where things live

| What | Where |
|---|---|
| Your diagrams | the workspace folder (default `~/Sketchboard`), as plain `.excalidraw` JSON |
| Templates | `<workspace>/templates/*.excalidraw`; any diagram you save there becomes a template |
| Config (workspace, open tabs, theme, export defaults) | `~/Library/Application Support/Sketchboard/config.json` |
| Component library | `~/Library/Application Support/Sketchboard/library.excalidrawlib` |
| Deleted diagrams | macOS Trash (via `send2trash`, never hard-deleted) |

## Features

- **Workspace:** pick a folder on first launch (default `~/Sketchboard`, created with
  `practice/`, `architecture/` and `templates/`). Change it in Settings (⌘,).
- **File tree:** create, rename (inline), move to Trash, drag to move, filter by name,
  reveal in Finder. Changes made in Finder or git show up live (watchdog).
- **Saving:** autosaves 1 s after your last edit, and ⌘S saves immediately. The
  saved/unsaved indicator shows in the toolbar and on each tab. Writes are atomic (temp
  file, fsync, `os.replace`). On quit, unsaved edits are flushed first.
- **Tabs:** several diagrams open at once; tabs and the active tab come back on relaunch.
- **Conflicts:** if a file changes on disk while you have unsaved edits, a banner offers
  *Reload from Disk* or *Keep Mine*. If it's deleted, you can save it again or close it.
- **Export** (toolbar or Export menu): PNG and JPEG at 1×/2×/3× with the background on
  or off (JPEG is always on white); SVG; vector PDF fitted to the diagram that keeps the
  hand-drawn font, with a raster fallback; raw `.excalidraw`; selection-only export;
  Copy as PNG to the clipboard.
- **Import:** ⌘O imports `.excalidraw` files (opened as tabs) and images (inserted into
  the canvas). You can also drag `.excalidraw` files onto the sidebar or canvas and
  images onto the canvas.
- **Architecture helpers:** a built-in library of common components (Client, Load
  Balancer, API Gateway, Service, Database, Cache, Queue, CDN, Object Storage, DNS,
  Worker), plus New from Template (⇧⌘N) with a blank board or a sectioned design template
  (framed zones for Requirements, Estimations, API, Data Model, High-Level Design and
  Deep Dives), and a 45 or 60 minute countdown timer.
- **Mac polish:** native File/Edit/View/Export/Window menus, an app icon, the
  `.excalidraw` file association, and a light theme by default (toggle in Settings, the
  View menu or Excalidraw's menu; the choice is remembered).

### Shortcuts

| | |
|---|---|
| ⌘N / ⇧⌘N / ⌥⌘N | New diagram / from template / new folder |
| ⌘O | Open / Import… |
| ⌘S | Save |
| ⌘W | Close tab |
| ⌃Tab / ⌃⇧Tab | Next / previous tab |
| ⇧⌘E | Export… |
| ⇧⌘C | Copy as PNG |
| ⇧⌘F | Filter diagrams |
| ⇧⌘R | Reveal in Finder |
| ⌃⌘S | Toggle sidebar |
| ⌘, | Settings |

All of Excalidraw's own shortcuts work too (tools 1–0, ⌘Z, ⌘D, ⌘[ ], ⌘⇧[ ], etc.).

## Choices made (and why)

- **npm instead of pnpm:** pnpm wasn't installed. Versions are pinned exactly
  (`.npmrc save-exact`, `package-lock.json`; `uv.lock` plus `==` pins in `pyproject.toml`).
- **PDF via svglib + reportlab instead of cairosvg:** no native cairo libraries to bundle
  into the .app. The SVG's embedded Excalifont subset is converted with fontTools and
  registered with reportlab, so PDF text keeps the hand-drawn look. If vector conversion
  fails, a 3× raster PDF is written instead.
- **Native menu built with PyObjC:** pywebview's menu API has no keyboard shortcuts or
  Undo/Redo. Sketchboard shortcuts that Excalidraw would otherwise swallow (⇧⌘E and
  others) are also caught by the UI in the capture phase (`frontend/src/shortcuts.ts`),
  so nothing fires twice. Tab switching uses ⌃Tab because ⌘⇧[ ] belong to Excalidraw's
  layer ordering.
- **One Excalidraw instance, remounted per tab:** simple and isolated. Each tab keeps
  its scene, scroll and zoom, but **undo history resets when you switch tabs.**
- **`'unsafe-eval'` in the CSP:** pywebview returns results to JS through `eval()`. All
  content is local, and the network directives (`connect-src`, `font-src`, `img-src`)
  stay locked to local sources.
- **Library and template text:** generated with Excalidraw's own skeleton API
  (`convertToExcalidrawElements`), so the files are standard Excalidraw.
- **Light theme by default**, not following the system appearance (by request).
- **py2app `optimize=0`:** py2app 0.28 + setuptools 84 crash when byte-compiling with
  optimization on.

## Known limitations

- Undo history is per tab session and resets when you switch tabs (see above).
- Excalidraw's "Browse libraries" button opens libraries.excalidraw.com in your browser.
  Its one-click "add to Excalidraw" can't call back into a local app, so download the
  `.excalidrawlib` file and use the Library menu's **Open** to import it.
- Excalidraw's font-subsetting web worker can't start from `file://`, so subsetting runs
  on the main thread (a one-off console error, but exports are correct).
- The app is unsigned and not notarized (personal use).
