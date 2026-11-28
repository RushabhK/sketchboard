"""Entry point: the pywebview window, native menu bar and macOS open-file events."""

from __future__ import annotations

import argparse
import logging
import os
import sys
import threading
from pathlib import Path
from typing import Any

import webview

from . import APP_NAME
from .api import Api
from .menu import install_menu

log = logging.getLogger(__name__)

DEV_URL = "http://localhost:5173"


def frontend_index() -> Path:
    """Built UI: inside the .app bundle (py2app sets RESOURCEPATH) or the repo checkout."""
    candidates = []
    if resources := os.environ.get("RESOURCEPATH"):
        candidates.append(Path(resources) / "frontend" / "index.html")
    candidates.append(Path(__file__).resolve().parents[2] / "frontend" / "dist" / "index.html")
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    raise SystemExit("Frontend is not built. Run `make build` (or `make dev` for the dev server).")


def install_open_file_handler(api: Api) -> None:
    """Handle Finder double-click / `open -a Sketchboard file.excalidraw`.

    pywebview owns the NSApplication delegate, so the handler is added to its class
    before the app starts running (launch-time documents arrive right after).
    """
    import objc
    from webview.platforms.cocoa import BrowserView

    def application_openURLs_(self: Any, app: Any, urls: Any) -> None:
        paths = [Path(str(url.path())) for url in urls if url.isFileURL()]
        threading.Thread(target=api._open_external, args=(paths,), daemon=True).start()

    objc.classAddMethods(
        BrowserView.AppDelegate,
        [
            objc.selector(
                application_openURLs_, selector=b"application:openURLs:", signature=b"v@:@@"
            )
        ],
    )


def run_probe(window: Any, script_path: str, quit_after: bool) -> None:
    """Dev/test aid: after the page loads, evaluate a JS file (may return a Promise)
    and log its JSON result. Used to verify the running app end to end."""
    if not window.events.loaded.wait(30):
        log.error("PROBE: page did not load")
    done = threading.Event()

    def callback(result: Any) -> None:
        log.info("PROBE RESULT: %s", result)
        done.set()

    try:
        value = window.evaluate_js(Path(script_path).read_text("utf-8"), callback)
        if value not in (None, True, "true"):
            log.info("PROBE RESULT: %s", value)
            done.set()
    except Exception as exc:
        log.error("PROBE ERROR: %s", exc)
        done.set()
    done.wait(120)
    if quit_after:
        window.destroy()


def snapshot_webview(window: Any, out: Path) -> None:
    """Dev/test aid: render the web view to a PNG (needs no screen-recording permission)."""
    import AppKit
    from PyObjCTools import AppHelper
    from webview.platforms.cocoa import BrowserView

    done = threading.Event()

    def handler(image: Any, error: Any) -> None:
        if image is not None:
            tiff = image.TIFFRepresentation()
            rep = AppKit.NSBitmapImageRep.imageRepWithData_(tiff)
            png = rep.representationUsingType_properties_(AppKit.NSBitmapImageFileTypePNG, {})
            png.writeToFile_atomically_(str(out), True)
        else:
            log.error("snapshot failed: %s", error)
        done.set()

    def take() -> None:
        view = BrowserView.instances[window.uid].webview
        view.takeSnapshotWithConfiguration_completionHandler_(None, handler)

    AppHelper.callAfter(take)
    done.wait(10)


def on_started(api: Api, window: Any) -> None:
    install_menu(api)
    if probe := os.environ.get("SKETCHBOARD_PROBE"):
        run_probe(window, probe, os.environ.get("SKETCHBOARD_PROBE_QUIT") == "1")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="sketchboard")
    parser.add_argument("--dev", action="store_true", help="load the Vite dev server")
    parser.add_argument("--debug", action="store_true", help="enable the Web Inspector")
    parser.add_argument("files", nargs="*", help=".excalidraw files to open")
    # py2app/LaunchServices may pass -psn_* arguments; ignore unknown flags.
    args, _unknown = parser.parse_known_args(argv)

    dev = args.dev or os.environ.get("SKETCHBOARD_DEV") == "1"
    logging.basicConfig(
        level=logging.DEBUG if os.environ.get("SKETCHBOARD_VERBOSE") else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    logging.getLogger("watchdog").setLevel(logging.WARNING)

    api = Api()
    if args.files:
        api._pending_open.extend(Path(f) for f in args.files)

    url = DEV_URL if dev else frontend_index().as_uri()
    log.info("Loading UI from %s", url)

    webview.settings["ALLOW_DOWNLOADS"] = True  # Excalidraw library "Save to…" uses a download
    webview.settings["SHOW_DEFAULT_MENUS"] = False
    window = webview.create_window(
        APP_NAME,
        url,
        js_api=api,
        width=1400,
        height=900,
        min_size=(800, 500),
        text_select=True,
        background_color="#121212" if _system_dark() else "#FFFFFF",
    )
    assert window is not None
    api._attach(window)
    if os.environ.get("SKETCHBOARD_PROBE"):
        api._snapshot = lambda name: snapshot_webview(window, _snapshot_path(name))
    window.events.closing += api._on_closing

    install_open_file_handler(api)
    webview.start(
        on_started,
        (api, window),
        debug=args.debug or dev,
        http_server=False,
        private_mode=True,
    )
    api._shutdown()


def _snapshot_path(name: str) -> Path:
    base = Path(os.environ.get("E2E_TMP") or ".")
    safe = "".join(c for c in name if c.isalnum() or c in "-_") or "snapshot"
    return base / f"{safe}.png"


def _system_dark() -> bool:
    try:
        from Foundation import NSUserDefaults

        style = NSUserDefaults.standardUserDefaults().stringForKey_("AppleInterfaceStyle")
        return bool(style == "Dark")
    except Exception:
        return False


if __name__ == "__main__":
    main(sys.argv[1:])
