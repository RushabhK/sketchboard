# Sketchboard

**A local-first macOS app for architecture diagrams.** Sketchboard puts the
[Excalidraw](https://github.com/excalidraw/excalidraw) editor in a native Mac window and
adds what you need to keep a whole body of design work in order: a folder-backed file
tree, tabs, autosave, a component library, templates and high-quality exports.

It's built for software architects, tech leads and engineers who sketch systems as part
of their work: service maps, data flows, deployment topologies, design docs and review
boards. Every diagram is a plain `.excalidraw` file in a folder you choose. There's no
cloud, no account, no telemetry, and no network access at runtime.

![Sketchboard showing a checkout platform architecture diagram, with the workspace file tree on the left and tabs along the top](docs/images/sketchboard.png)

## Contents

- [Why I built this](#why-i-built-this)
- [Why a desktop app?](#why-a-desktop-app)
- [Who it's for and how they use it](#who-its-for-and-how-they-use-it)
- [Features](#features)
- [Installation](#installation)
- [Getting started](#getting-started)
- [How it works](#how-it-works)
- [Development](#development)
- [Design decisions](#design-decisions)
- [Known limitations](#known-limitations)

## Why I built this

Drawing system architecture diagrams is part of my everyday job. A new service needs a
picture before it needs code. A design discussion goes better when there's a box-and-arrow
sketch everyone can point at. A teammate joining a project understands the system
faster from one good diagram than from ten pages of docs. Over the years, the whiteboard,
real or virtual, has been how I think, explain and build with the people around me.

Lately I've been leaning on coding agents like Claude Code and Codex for much of my work,
including diagrams. Ask for "a service talking to a queue and a database" and you get one
in seconds. It's impressive, but somewhere along the way I noticed I'd stopped *drawing*.
The diagram arrived finished, and the thinking that used to happen while I placed each
box and argued with myself about each arrow didn't happen any more. Sketching a system by
hand is how I understand it, and handing that to an LLM for trivial diagrams took the fun
(and a bit of the understanding) out of it.

So I wanted something simple: a place on my own machine where I draw by hand again, and
where all my architecture diagrams live together, organized, versioned with git, and
ready to share with my team. No account, no cloud, and no agent or LLM needed to make a
diagram of three services and a cache.

Sketchboard is that tool, deliberately kept small. It wraps the Excalidraw editor I
already enjoy in a native Mac app and adds only what my day-to-day work needs: a folder of
diagrams, tabs, autosave, a handful of reusable components and templates, and clean
exports for docs and chats.

And yes, I vibe-coded the app itself with a coding agent. That felt like the right
division of labor: let the agent write the plumbing, and keep the drawing for myself.

## Why a desktop app?

Excalidraw in the browser is excellent for a quick sketch. Architecture work is
different: you end up with dozens of related diagrams that need to live next to the code,
get reviewed, be versioned, and stay private. Sketchboard is a desktop app for these
reasons:

- **Your diagrams are files you own.** In the browser, the working canvas lives in browser
  storage, and keeping a library of diagrams organized means saving and reopening files
  by hand. Sketchboard works directly on a folder of `.excalidraw` files, so Finder, git,
  backups and other editors all see the same thing.
- **Architecture is often confidential.** Sketchboard makes no network requests at all.
  A strict Content-Security-Policy blocks them, fonts and assets are bundled, and there's
  no telemetry. Unreleased systems and internal topologies stay on your machine.
- **It works like a real editor.** A file tree, multiple tabs, autosave, crash-safe
  writes, Trash instead of permanent deletion, live reload when files change on disk,
  native menus and shortcuts, and double-clicking a `.excalidraw` file in Finder all need
  an app, not a browser tab.
- **Better exports.** Diagrams go straight to PNG, JPEG, SVG or a vector PDF that keeps
  Excalidraw's hand-drawn font, through native Save dialogs, ready for design docs,
  wikis and slides.
- **Light and native.** It uses macOS's built-in WebKit (WKWebView) rather than bundling
  a browser engine, opens no ports and runs a single process.

```mermaid
flowchart LR
    You(["Architect / tech lead / engineer"]) --> App["Sketchboard.app"]
    App <-->|"read / write .excalidraw"| WS[("Workspace folder<br/>~/Sketchboard or a repo's docs/")]
    WS <-->|"commit, pull, review"| Git["Git repository"]
    WS <-->|"same files"| Finder["Finder, backups,<br/>excalidraw.com"]
    App -->|"PNG · JPEG · SVG · PDF<br/>copy as PNG"| Docs["Design docs, RFCs,<br/>wikis, slides, chat"]
```

## Who it's for and how they use it

| Use case | How Sketchboard helps |
|---|---|
| **Architecture diagrams next to the code** | Point the workspace at a repo's `docs/architecture` folder. Diagrams are diffable JSON, show up in pull requests, and refresh live when you `git pull`. |
| **Design docs, RFCs and ADRs** | Export SVG or PNG (1×–3×) for Confluence, Notion, Google Docs or Markdown, or a vector PDF for sharing. Export only the selected part of a diagram for a focused figure. |
| **Design reviews and whiteboarding sessions** | Start from the *Greenfield System* template, a canvas for designing a new system from scratch (requirements, estimates, API, data model, high-level design, deep dives), drag in components from the library, and timebox the session with the 45/60 minute countdown. |
| **Service maps and system overviews** | Keep one diagram per domain (platform, payments, data …) in folders, and keep several open in tabs while you cross-reference. |
| **Quick sharing** | ⇧⌘C copies the diagram (or the selection) as a PNG, ready to paste into chat or an issue. |
| **Confidential or offline work** | Everything stays on disk; nothing is sent anywhere. It works on a plane. |

## Features

**Drawing:** the complete Excalidraw editor: rectangles, diamonds, ellipses, arrows
that stay bound to shapes, lines, freehand, text, images, frames, eraser, grid,
snapping, alignment and layering, dark mode, and all of Excalidraw's keyboard shortcuts.
New text uses **Cascadia Code** by default, a clean monospaced font that suits service
names, endpoints, config keys and code snippets. Switch to Excalifont (hand-drawn),
Nunito or Comic Shanns from the font picker at any time; your choice carries across tabs
for the rest of the session. All fonts are embedded in SVG and PDF exports.

**Two-sided arrows:** for request/response, replication or any two-way flow, press ⇧⌘A
(Edit ▸ Two-Sided Arrows) to put arrowheads on both ends of the selected arrows; press it
again to go back to one. With nothing selected, it switches whether new arrows are drawn
two-sided, and that carries across tabs for the session. The library also has a ready-made
**Two-way Arrow**, and Excalidraw's arrowhead picker sets each end individually.

**Organizing:**
- **Workspace folder** chosen on first launch (default `~/Sketchboard`, created with a
  few starter folders including `templates/`). Change it any time in Settings (⌘,).
- **File tree sidebar:** create, rename inline, drag to move, filter by name, reveal in
  Finder, and move to Trash (never permanently deleted).
- **Tabs:** open several diagrams at once; open tabs come back when you relaunch.

**Saving and sync:**
- **Autosave** one second after your last edit, plus ⌘S. Each tab and the toolbar show
  saved or unsaved status.
- **Crash-safe writes:** every save goes to a temp file, is flushed to disk, then swapped
  in atomically. Unsaved edits are flushed when you quit.
- **Live file watching:** changes from Finder, git or another editor appear immediately.
  If a file changes while you have unsaved edits, you choose *Reload from Disk* or
  *Keep Mine*.

**Reusing work:**
- **Component library** of labeled building blocks: Client, Load Balancer, API Gateway,
  Service, Database, Cache, Queue, CDN, Object Storage, DNS, Worker and a Two-way Arrow. Add your own
  shapes to it; your library is saved between sessions.
- **Templates:** *New from Template* (⇧⌘N) offers a blank board, the *Greenfield
  System* template for designing a new system from scratch, and any diagram you save in `templates/`, so your team's standard layouts
  can live in the repo.

**Sharing and exporting:**
- PNG and JPEG at 1×, 2× or 3×, with or without the background (JPEG is always on white).
- SVG, and vector PDF fitted to the diagram that keeps the hand-drawn font (with a
  high-resolution raster fallback).
- Raw `.excalidraw` copies, export of just the selection, and Copy as PNG.
- **Import:** ⌘O brings in `.excalidraw` files (opened as tabs) and images (placed on the
  canvas). Drag and drop works too.

**Native macOS:** File, Edit, View, Export and Window menus with standard shortcuts, an
app icon, the `.excalidraw` file association (double-click in Finder), and light or dark
appearance (light by default, and your choice is remembered).

```mermaid
flowchart LR
    Canvas["Excalidraw canvas"] -->|"exportToBlob"| PNG["PNG bytes"]
    Canvas -->|"exportToSvg"| SVG["SVG text"]
    Canvas -->|"serializeAsJSON"| RAW[".excalidraw JSON"]
    PNG --> Py["Python: native Save dialog"]
    SVG --> Py
    RAW --> Py
    Py --> OutPNG["image.png"]
    Py -->|"Pillow, flatten on white"| OutJPG["image.jpg"]
    Py --> OutSVG["image.svg"]
    Py -->|"svglib + reportlab,<br/>embedded Excalifont"| OutPDF["vector .pdf"]
    Py -->|"NSPasteboard"| Clip["Clipboard"]
```

### Keyboard shortcuts

| Shortcut | Action |
|---|---|
| ⌘N / ⇧⌘N / ⌥⌘N | New diagram / new from template / new folder |
| ⌘O | Open / Import… |
| ⌘S | Save |
| ⌘W | Close tab |
| ⌃Tab / ⌃⇧Tab | Next / previous tab |
| ⇧⌘E | Export… |
| ⇧⌘C | Copy as PNG |
| ⇧⌘A | Two-sided arrows (selected arrows, or the default for new ones) |
| ⇧⌘F | Filter diagrams |
| ⇧⌘R | Reveal in Finder |
| ⌃⌘S | Toggle sidebar |
| ⌘, | Settings |

Excalidraw's own shortcuts work too (tools 1–0, ⌘Z, ⌘D, ⌘[ ] and ⌘⌥[ ] for layering, and so on).

## Installation

**Requirements:** a Mac with Apple Silicon (M1 or later) running macOS 13 Ventura or
later.

### Option A: download the app

1. Download `Sketchboard.dmg` from this repository's **Releases** page.
2. Open the dmg and drag **Sketchboard** onto **Applications**.
3. Eject the dmg, then open Sketchboard from Applications or Spotlight.

The app isn't signed with an Apple Developer ID, so macOS blocks the first launch of a
downloaded copy. You only need to approve it once:

- **macOS 15 Sequoia and later:** open Sketchboard once and dismiss the warning. Then go
  to **System Settings → Privacy & Security**, scroll to *Security*, click
  **Open Anyway** next to the Sketchboard message, and confirm.
- **macOS 13 Ventura and 14 Sonoma:** in Applications, right-click (or Control-click)
  Sketchboard, choose **Open**, then click **Open** in the dialog.
- **Any version, from Terminal:**
  ```sh
  xattr -dr com.apple.quarantine /Applications/Sketchboard.app
  ```

### Option B: build from source

You need the Xcode Command Line Tools, [Homebrew](https://brew.sh), uv and Node 20+:

```sh
xcode-select --install          # skip if already installed
brew install uv node

git clone https://github.com/<your-account>/sketchboard.git
cd sketchboard
make setup                      # Python 3.13 venv via uv + npm dependencies
make package                    # builds dist/Sketchboard.app and dist/Sketchboard.dmg
cp -R dist/Sketchboard.app /Applications/
```

`uv` downloads Python 3.13 automatically if you don't have it. An app you build
yourself isn't quarantined, so it opens without the Gatekeeper steps above.

### Opening `.excalidraw` files from Finder

After installation, double-clicking any `.excalidraw` file opens it in Sketchboard. Files
from outside your workspace are copied into it first, so the original is never changed.
If Finder keeps opening another app, select a `.excalidraw` file, choose
**File → Get Info → Open with → Sketchboard**, then click **Change All…**.

### Uninstalling

Drag Sketchboard from Applications to the Trash. To also remove its settings and
library, delete `~/Library/Application Support/Sketchboard/`. Your diagrams stay in your
workspace folder.

## Getting started

1. **Pick a workspace.** On first launch, choose **Use ~/Sketchboard** or **Choose
   Folder…** (for example, a repo's `docs/architecture` directory).
2. **Create a diagram** with ⌘N, or ⇧⌘N to start from a template. Name it inline in the
   sidebar.
3. **Draw.** Open **Library** (top right of the canvas) and drag components onto the
   board. Connect them with arrows (A, or 5); arrows stay attached when you move shapes.
   Press ⇧⌘A to make an arrow two-sided.
4. **Organize.** Create folders, and drag diagrams between them. Use the filter box (⇧⌘F)
   to find one.
5. **Share.** Use ⇧⌘E to export, or ⇧⌘C to copy a PNG. Select part of the diagram first
   to export only that part.

Saving is automatic. The dot next to *Saved* in the toolbar turns orange while there are
unsaved edits.

## Where things live

| What | Where |
|---|---|
| Your diagrams | your workspace folder (default `~/Sketchboard`), as plain `.excalidraw` JSON |
| Templates | `<workspace>/templates/*.excalidraw`; any diagram you put there becomes a template |
| Settings (workspace, open tabs, theme, export defaults) | `~/Library/Application Support/Sketchboard/config.json` |
| Component library | `~/Library/Application Support/Sketchboard/library.excalidrawlib` |
| Deleted diagrams | the macOS Trash |

## How it works

Sketchboard is one process: Python owns the window, the files and the operating system
integration. The UI is a React app running in macOS's WebKit view. They talk over
pywebview's JavaScript bridge, so there's no local web server and no open port.

```mermaid
flowchart TB
    subgraph App["Sketchboard.app (single process, no open ports)"]
        direction TB
        subgraph UI["WKWebView: React + TypeScript"]
            Ex["Excalidraw editor<br/>(fonts bundled locally)"]
            Shell["Sidebar · tabs · toolbar<br/>export dialog · settings"]
            Bridge["bridge.ts<br/>typed API client"]
            Ex --- Shell --- Bridge
        end
        subgraph Py["Python 3.13 (pywebview)"]
            API["api.py<br/>the only surface the UI can call"]
            WSM["workspace.py<br/>tree · create/rename/move · Trash · watcher"]
            Store["storage.py<br/>atomic writes · path guard"]
            Exp["export.py<br/>Pillow · svglib + reportlab"]
            Cfg["config.py"]
            Menu["app.py · menu.py<br/>window · native menus · Finder open events"]
            API --> WSM --> Store
            API --> Exp
            API --> Cfg
        end
        Bridge -->|"window.pywebview.api.method() → Promise"| API
        API -.->|"evaluate_js: fs-changed, menu, open-files"| Bridge
    end
    Store --> Disk[("Workspace folder<br/>*.excalidraw")]
    Cfg --> Support[("~/Library/Application Support/Sketchboard")]
    Disk -.->|"watchdog events"| WSM
```

Saving and live sync work like this:

```mermaid
sequenceDiagram
    actor User
    participant UI as Excalidraw UI
    participant Py as Python api
    participant FS as Workspace folder
    participant W as File watcher

    User->>UI: edit the diagram
    Note over UI: debounce, 1 s after the last edit
    UI->>Py: write_diagram(path, json)
    Py->>Py: check the path stays inside the workspace
    Py->>FS: write temp file, fsync, atomic rename
    FS-->>W: change event
    W->>W: recognize our own write, ignore it
    Py-->>UI: saved

    Note over FS: later: git pull or Finder edit
    FS-->>W: change event
    W->>UI: fs-changed(path)
    alt tab has no unsaved edits
        UI->>Py: read_diagram(path)
        Py-->>UI: new content (canvas reloads)
    else tab has unsaved edits
        UI-->>User: banner: Reload from Disk / Keep Mine
    end
```

Every path the UI sends is resolved and checked against the workspace root, which
rejects `..`, absolute paths and symlinks that point outside. The only exceptions are
files you pick yourself in a native Open or Save dialog.

Project layout:

```
backend/sketchboard/   Python app (app, api, workspace, storage, export, config, menu)
frontend/              React app (bridge.ts, App.tsx, components/, docs.ts, exporter.ts …)
tests/                 pytest suite; tests/e2e/ probes that drive the real app window
packaging/             py2app setup, icon generator, dmg script
scripts/               e2e runner and README screenshot generator
```

## Development

```sh
make setup      # uv sync (Python 3.13 .venv) + npm ci
make dev        # Vite dev server with hot reload + the app window pointed at it
make run        # build the UI, then run the app against frontend/dist (like the release)
make test       # pytest
make check      # ruff + mypy (strict) + tsc (strict) + pytest
make e2e        # end-to-end probes against the real window
make package    # dist/Sketchboard.app + dist/Sketchboard.dmg
make screenshot # regenerate docs/images/sketchboard.png
```

`make dev` turns on the Web Inspector (right-click → Inspect Element), and UI errors are
forwarded to the terminal.

**End-to-end probes:** `scripts/e2e.sh tests/e2e/m3.js` launches the real app with a
temporary workspace and settings folder, runs the probe script inside the page, and
prints `PROBE RESULT`. Probes drive the UI, check files on disk, post real key events
through AppKit to test the menu shortcuts, and save window snapshots. The probe-only
hooks (`debug_*` in `api.py`) do nothing unless `SKETCHBOARD_PROBE` is set. To test the
packaged app, set `E2E_APP=dist/Sketchboard.app/Contents/MacOS/Sketchboard`.

## Design decisions

- **pywebview + WKWebView, not Electron:** native WebKit, a small single process, and a
  Python backend for files, exports and OS integration.
- **No HTTP server:** the built UI loads from `file://`, and the CSP restricts every
  network directive to local sources. `'unsafe-eval'` is allowed only because pywebview
  returns bridge results through `eval()`.
- **PDF via svglib + reportlab instead of cairosvg:** no native cairo libraries to
  bundle. The font subsets embedded in the SVG (Excalifont, Cascadia Code …) are
  converted with fontTools and registered with reportlab, so PDF text keeps its look.
- **Native menu built with PyObjC:** pywebview's menu API has no keyboard shortcuts.
  Shortcuts that Excalidraw would otherwise consume (such as ⇧⌘E) are caught first by
  the UI (`frontend/src/shortcuts.ts`), so nothing fires twice. Tab switching uses ⌃Tab,
  as in Safari.
- **One Excalidraw instance, remounted per tab:** simple and isolated. Each tab keeps
  its scene, scroll and zoom.
- **Standard file format:** library items and templates are generated with Excalidraw's
  own element API, so everything opens on excalidraw.com too.
- **Pinned dependencies:** exact versions in `pyproject.toml` / `uv.lock` and
  `package.json` / `package-lock.json`.

## Known limitations

- Undo history resets when you switch tabs.
- Excalidraw's *Browse libraries* button opens libraries.excalidraw.com in your browser,
  but its one-click install can't call back into a desktop app. Download the
  `.excalidrawlib` file and import it from the Library panel's menu instead.
- Excalidraw's font-subsetting worker can't start from `file://`, so subsetting runs on
  the main thread during exports (a harmless console message).
- Apple Silicon only, and the app isn't signed or notarized, so first launch needs the
  one-time Gatekeeper approval described above.
