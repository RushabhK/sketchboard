"""The js_api object exposed to the UI as `window.pywebview.api`.

pywebview exposes every public attribute recursively, so all state lives in
underscore-prefixed attributes; only the methods below are callable from JS.
Exceptions become rejected promises in JS with the exception message.
"""

from __future__ import annotations

import base64
import json
import logging
import os
import threading
from pathlib import Path
from typing import Any, TypedDict

from . import __version__
from .config import DEFAULT_WORKSPACE, ConfigStore, support_dir
from .export import (
    FILE_TYPES,
    ExportError,
    copy_png_to_clipboard,
    decode_b64,
    write_export,
)
from .storage import PathError, atomic_write_text
from .workspace import EXT, TreeNode, WorkspaceManager, WorkspaceWatcher

log = logging.getLogger(__name__)
js_log = logging.getLogger("sketchboard.ui")

IMAGE_TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
}


class InitState(TypedDict):
    version: str
    workspace: str | None
    defaultWorkspace: str
    freshWorkspace: bool
    openTabs: list[str]
    activeTab: str | None
    sidebarCollapsed: bool
    sidebarWidth: int
    exportScale: int
    exportBackground: bool
    theme: str
    pendingOpen: list[str]


class Api:
    def __init__(self, config: ConfigStore | None = None) -> None:
        self._config = config or ConfigStore()
        self._window: Any = None
        self._manager: WorkspaceManager | None = None
        self._watcher: WorkspaceWatcher | None = None
        self._ui_ready = False
        self._fresh_workspace = False
        self._pending_open: list[Path] = []  # external files to open once the UI is ready
        self._emit_lock = threading.Lock()
        self._dirty = False
        self._close_flushed = False
        self._flushed = threading.Event()
        self._library_path = support_dir() / "library.excalidrawlib"
        self._snapshot: Any = None  # set by app.py only for end-to-end probe runs
        ws = self._config.config.workspace
        if ws and Path(ws).is_dir():
            self._set_workspace(Path(ws), persist=False)

    # ------------------------------------------------------------------ internal

    def _attach(self, window: Any) -> None:
        self._window = window

    def _set_workspace(self, root: Path, persist: bool = True) -> None:
        self._fresh_workspace = WorkspaceManager.initialize(root)
        if self._watcher:
            self._watcher.stop()
        self._manager = WorkspaceManager(root)
        self._watcher = WorkspaceWatcher(self._manager, self._on_fs_change)
        self._watcher.start()
        if persist:
            self._config.update(workspace=str(self._manager.root), open_tabs=[], active_tab=None)

    def _on_closing(self) -> bool | None:
        """Window close / Cmd+Q. With unsaved edits, cancel once, let the UI save, then close."""
        if not self._dirty or self._close_flushed or not self._ui_ready:
            return None
        self._close_flushed = True
        threading.Thread(target=self._flush_then_close, daemon=True).start()
        return False

    def _flush_then_close(self) -> None:
        self._flushed.clear()
        self._emit("flush", {})
        if not self._flushed.wait(5):
            log.warning("UI did not confirm saving before quit")
        self._window.destroy()

    def _shutdown(self) -> None:
        if self._watcher:
            self._watcher.stop()

    def _ws(self) -> WorkspaceManager:
        if self._manager is None:
            raise PathError("No workspace selected")
        return self._manager

    def _emit(self, event: str, payload: Any) -> None:
        """Push an event to the UI (thread-safe; dropped if the UI is not ready)."""
        if not self._window or not self._ui_ready:
            return
        script = f"window.__sb && window.__sb.emit({json.dumps(event)}, {json.dumps(payload)})"
        with self._emit_lock:
            try:
                self._window.evaluate_js(script)
            except Exception:
                log.exception("emit %s failed", event)

    def _on_fs_change(self, changed: list[str], structural: bool) -> None:
        self._emit("fs-changed", {"changed": changed, "structural": structural})

    def _menu(self, action: str) -> None:
        self._emit("menu", {"action": action})

    def _open_external(self, paths: list[Path]) -> None:
        """Files opened from Finder / `open -a`. Diagrams outside the workspace are imported."""
        if not self._ui_ready or self._manager is None:
            self._pending_open.extend(paths)
            return
        rels = self._resolve_external(paths)
        if rels:
            self._emit("open-files", {"paths": rels})

    def _resolve_external(self, paths: list[Path], dest_dir: str = "") -> list[str]:
        manager = self._ws()
        rels: list[str] = []
        for path in paths:
            path = path.expanduser().resolve()
            if path.suffix != EXT or not path.is_file():
                continue
            try:
                rels.append(manager.ws.rel(path))
            except PathError:
                # Outside the workspace: copy it into the workspace root.
                rels.append(manager.import_file(path, dest_dir))
        return rels

    # ------------------------------------------------------------------ app / config

    def init(self) -> InitState:
        """Called once by the UI on startup."""
        self._ui_ready = True
        cfg = self._config.config
        pending: list[str] = []
        if self._manager is not None and self._pending_open:
            pending = self._resolve_external(self._pending_open)
            self._pending_open = []
        fresh, self._fresh_workspace = self._fresh_workspace, False
        return {
            "version": __version__,
            "workspace": str(self._manager.root) if self._manager else None,
            "defaultWorkspace": str(DEFAULT_WORKSPACE),
            "freshWorkspace": fresh,
            "openTabs": cfg.open_tabs,
            "activeTab": cfg.active_tab,
            "sidebarCollapsed": cfg.sidebar_collapsed,
            "sidebarWidth": cfg.sidebar_width,
            "exportScale": cfg.export_scale,
            "exportBackground": cfg.export_background,
            "theme": cfg.theme if cfg.theme in ("light", "dark") else "light",
            "pendingOpen": pending,
        }

    def set_dirty(self, dirty: bool) -> None:
        """UI reports whether any open tab has unsaved changes."""
        self._dirty = bool(dirty)

    def flushed(self) -> None:
        """UI finished saving everything after a `flush` event."""
        self._flushed.set()

    def _probe_answer(self, env: str) -> tuple[str, ...] | None:
        """In probe runs, native dialogs (which are modal) are answered from env vars."""
        value = os.environ.get(env) if self._snapshot is not None else None
        return tuple(value.split(os.pathsep)) if value else None

    def debug_snapshot(self, name: str) -> None:
        """End-to-end probes only: save a PNG of the window into the probe's temp dir."""
        if self._snapshot is not None:
            self._snapshot(name)

    def debug_external_write(self, rel: str, content: str | None) -> None:
        """End-to-end probes only: simulate an edit/delete made outside the app (Finder, git)."""
        if self._snapshot is None:
            raise PermissionError("Only available in probe runs")
        path = self._ws().ws.resolve(rel)
        if content is None:
            path.unlink()
        else:
            path.write_text(content, "utf-8")

    def debug_key(self, chars: str, modifiers: list[str]) -> None:
        """End-to-end probes only: post a real key-down NSEvent to the app, exercising
        the same WKWebView -> menu key-equivalent path as a physical keyboard."""
        if self._snapshot is None:
            raise PermissionError("Only available in probe runs")
        import AppKit
        from PyObjCTools import AppHelper

        flags = 0
        for m in modifiers:
            flags |= {
                "cmd": AppKit.NSEventModifierFlagCommand,
                "shift": AppKit.NSEventModifierFlagShift,
                "opt": AppKit.NSEventModifierFlagOption,
                "ctrl": AppKit.NSEventModifierFlagControl,
            }[m]

        # macOS virtual key codes (ANSI layout), so the page sees the right KeyboardEvent.code.
        codes = {
            "a": 0,
            "s": 1,
            "d": 2,
            "f": 3,
            "h": 4,
            "g": 5,
            "z": 6,
            "x": 7,
            "c": 8,
            "v": 9,
            "b": 11,
            "q": 12,
            "w": 13,
            "e": 14,
            "r": 15,
            "y": 16,
            "t": 17,
            "o": 31,
            "u": 32,
            "i": 34,
            "p": 35,
            "l": 37,
            "j": 38,
            "k": 40,
            "n": 45,
            "m": 46,
            "\t": 48,
        }
        code = codes.get(chars.lower(), 0)

        def post() -> None:
            app = AppKit.NSApplication.sharedApplication()
            app.activateIgnoringOtherApps_(True)
            window = app.keyWindow() or app.mainWindow() or app.windows()[0]
            window.makeKeyAndOrderFront_(None)
            log.debug("menu: %s", [str(i.title()) for i in app.mainMenu().itemArray()])
            for kind in (AppKit.NSEventTypeKeyDown, AppKit.NSEventTypeKeyUp):
                event = AppKit.NSEvent.keyEventWithType_location_modifierFlags_timestamp_windowNumber_context_characters_charactersIgnoringModifiers_isARepeat_keyCode_(  # noqa: E501
                    kind, (0, 0), flags, 0, window.windowNumber(), None, chars, chars, False, code
                )
                app.postEvent_atStart_(event, False)

        AppHelper.callAfter(post)

    def log(self, level: str, message: str) -> None:
        js_log.log(logging.getLevelNamesMapping().get(level.upper(), logging.INFO), "%s", message)

    def choose_workspace(self) -> dict[str, Any] | None:
        """Native folder picker. Returns {workspace, fresh} or None if cancelled."""
        current = self._manager.root if self._manager else DEFAULT_WORKSPACE
        start = current if current.exists() else current.parent
        result = self._window.create_file_dialog(20, directory=str(start))  # FileDialog.FOLDER
        if not result:
            return None
        return self._use_workspace(Path(result[0]))

    def use_default_workspace(self) -> dict[str, Any]:
        return self._use_workspace(DEFAULT_WORKSPACE)

    def _use_workspace(self, root: Path) -> dict[str, Any]:
        self._set_workspace(root)
        fresh, self._fresh_workspace = self._fresh_workspace, False
        return {"workspace": str(self._ws().root), "fresh": fresh}

    def save_session(self, open_tabs: list[str], active_tab: str | None) -> None:
        self._config.update(open_tabs=list(open_tabs), active_tab=active_tab)

    def save_prefs(self, prefs: dict[str, Any]) -> None:
        allowed = {
            "sidebarCollapsed": "sidebar_collapsed",
            "sidebarWidth": "sidebar_width",
            "exportScale": "export_scale",
            "exportBackground": "export_background",
            "theme": "theme",
        }
        if prefs.get("theme") not in (None, "light", "dark"):
            raise ValueError("theme must be 'light' or 'dark'")
        self._config.update(**{allowed[k]: v for k, v in prefs.items() if k in allowed})

    def reveal(self, rel: str) -> None:
        """Show a file or folder in Finder."""
        from AppKit import NSWorkspace
        from Foundation import NSURL

        path = self._ws().ws.resolve(rel)
        NSWorkspace.sharedWorkspace().activateFileViewerSelectingURLs_(
            [NSURL.fileURLWithPath_(str(path))]
        )

    # ------------------------------------------------------------------ files

    def list_tree(self) -> list[TreeNode]:
        return self._ws().tree()

    def read_diagram(self, rel: str) -> dict[str, Any]:
        manager = self._ws()
        return {"content": manager.read(rel), "mtime": manager.mtime(rel)}

    def write_diagram(self, rel: str, content: str) -> dict[str, Any]:
        _check_scene(content)
        return {"mtime": self._ws().write(rel, content)}

    def create_diagram(self, parent: str, name: str, content: str | None = None) -> str:
        if content is not None:
            _check_scene(content)
        return self._ws().create_diagram(parent, name, content)

    def create_folder(self, parent: str, name: str) -> str:
        return self._ws().create_folder(parent, name)

    def rename(self, rel: str, new_name: str) -> str:
        return self._ws().rename(rel, new_name)

    def move(self, rel: str, dest_dir: str) -> str:
        return self._ws().move(rel, dest_dir)

    def trash(self, rel: str) -> None:
        self._ws().trash(rel)

    def list_templates(self) -> list[TreeNode]:
        return self._ws().templates()

    # ------------------------------------------------------------------ library

    def load_library(self) -> str | None:
        try:
            return self._library_path.read_text("utf-8")
        except FileNotFoundError:
            return None

    def save_library(self, content: str) -> None:
        json.loads(content)  # must be valid JSON
        atomic_write_text(self._library_path, content)

    # ------------------------------------------------------------------ import / export

    def import_dialog(self, dest_dir: str = "") -> dict[str, Any] | None:
        """Open dialog for .excalidraw files and images. Diagrams from outside the
        workspace are copied into `dest_dir`; images are returned for the canvas."""
        result = self._probe_answer("SKETCHBOARD_PROBE_IMPORT") or self._window.create_file_dialog(
            10,
            allow_multiple=True,
            file_types=(
                "Diagrams and images (*.excalidraw;*.png;*.jpg;*.jpeg;*.gif;*.webp;*.svg)",
                "All files (*.*)",
            ),
        )
        if not result:
            return None
        paths = [Path(p) for p in result]
        diagrams = [p for p in paths if p.suffix == EXT]
        images = []
        for p in paths:
            mime = IMAGE_TYPES.get(p.suffix.lower())
            if mime:
                data = base64.b64encode(p.read_bytes()).decode("ascii")
                images.append(
                    {"name": p.name, "mime": mime, "dataURL": f"data:{mime};base64,{data}"}
                )
        return {"diagrams": self._resolve_external(diagrams, dest_dir), "images": images}

    def export(self, kind: str, suggested_name: str, data: dict[str, Any]) -> dict[str, Any] | None:
        """Show a native Save dialog, then write the export. `data` has `text` and/or `png`."""
        if kind not in FILE_TYPES:
            raise ExportError(f"Unknown export kind {kind!r}")
        cfg = self._config.config
        directory = cfg.last_export_dir or str(Path.home() / "Desktop")
        probe_dir = self._probe_answer("SKETCHBOARD_PROBE_EXPORT_DIR")
        target = (
            str(Path(probe_dir[0]) / suggested_name)
            if probe_dir
            else self._window.create_file_dialog(
                30,
                directory=directory,
                save_filename=suggested_name,
                file_types=(FILE_TYPES[kind],),
            )
        )
        if not target:
            return None
        target_path = Path(target if isinstance(target, str) else target[0])
        final, method = write_export(
            target_path,
            kind,  # type: ignore[arg-type]
            text=data.get("text"),
            png_b64=data.get("png"),
            raster_scale=float(data.get("rasterScale", 2)),
        )
        self._config.update(last_export_dir=str(final.parent))
        return {"path": str(final), "method": method}

    def copy_png(self, png_b64: str) -> None:
        copy_png_to_clipboard(decode_b64(png_b64))


def _check_scene(content: str) -> None:
    """Refuse to write anything that is not an Excalidraw scene."""
    try:
        data = json.loads(content)
    except ValueError as exc:
        raise ValueError("Diagram content is not valid JSON") from exc
    if not isinstance(data, dict) or data.get("type") != "excalidraw":
        raise ValueError("Diagram content is not an Excalidraw scene")
