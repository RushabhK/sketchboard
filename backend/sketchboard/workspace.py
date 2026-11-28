"""Workspace file tree, CRUD operations and the filesystem watcher."""

from __future__ import annotations

import logging
import os
import shutil
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any, Literal, TypedDict

from send2trash import send2trash
from watchdog.events import FileSystemEvent, FileSystemEventHandler
from watchdog.observers import Observer

from .storage import PathError, Workspace, atomic_write_text, is_temp_file, validate_name

log = logging.getLogger(__name__)

EXT = ".excalidraw"
DEFAULT_FOLDERS = ("practice", "architecture", "templates")
TEMPLATES_DIR = "templates"
IGNORED_DIRS = {".git", "node_modules", "__pycache__", ".venv"}

EMPTY_SCENE = (
    '{\n  "type": "excalidraw",\n  "version": 2,\n  "source": "sketchboard",\n'
    '  "elements": [],\n  "appState": {"viewBackgroundColor": "#ffffff"},\n  "files": {}\n}\n'
)


class TreeNode(TypedDict, total=False):
    name: str
    path: str
    kind: Literal["dir", "file"]
    mtime: float
    children: list[TreeNode]


def is_diagram(path: Path) -> bool:
    return path.suffix == EXT and not path.name.startswith(".")


def _visible(path: Path) -> bool:
    return not path.name.startswith(".") and path.name not in IGNORED_DIRS


def ensure_diagram_name(name: str) -> str:
    """'foo' -> 'foo.excalidraw'; validates the component."""
    name = validate_name(name)
    if not name.endswith(EXT):
        name += EXT
    return validate_name(name)


def unique_path(path: Path) -> Path:
    """'a.excalidraw' -> 'a 2.excalidraw' (Finder-style) if the name is taken."""
    if not path.exists():
        return path
    stem = path.name[: -len(EXT)] if path.name.endswith(EXT) else path.name
    suffix = EXT if path.name.endswith(EXT) else ""
    n = 2
    while True:
        candidate = path.with_name(f"{stem} {n}{suffix}")
        if not candidate.exists():
            return candidate
        n += 1


class WorkspaceManager:
    """All diagram/folder operations, confined to one workspace root."""

    def __init__(self, root: Path) -> None:
        self.ws = Workspace(root)
        # path -> mtime_ns of our own most recent write, to suppress watcher echoes.
        self._own_writes: dict[str, int] = {}
        self._lock = threading.Lock()

    @property
    def root(self) -> Path:
        return self.ws.root

    # ---------- setup ----------

    @staticmethod
    def initialize(root: Path) -> bool:
        """Create the root and default folders. Returns True if the root was new/empty."""
        root = Path(root).expanduser()
        fresh = not root.exists() or not any(p for p in root.iterdir() if _visible(p))
        root.mkdir(parents=True, exist_ok=True)
        if fresh:
            for folder in DEFAULT_FOLDERS:
                (root / folder).mkdir(exist_ok=True)
        return fresh

    # ---------- reading ----------

    def tree(self) -> list[TreeNode]:
        return self._list_dir(self.root)

    def _list_dir(self, directory: Path) -> list[TreeNode]:
        nodes: list[TreeNode] = []
        try:
            entries = sorted(directory.iterdir(), key=lambda p: p.name.lower())
        except OSError as exc:
            log.warning("Cannot list %s: %s", directory, exc)
            return nodes
        dirs: list[TreeNode] = []
        files: list[TreeNode] = []
        for entry in entries:
            if not _visible(entry):
                continue
            try:
                rel = self.ws.rel(entry)  # also drops symlinks that point outside
            except PathError:
                continue
            if entry.is_dir():
                dirs.append(
                    {
                        "name": entry.name,
                        "path": rel,
                        "kind": "dir",
                        "children": self._list_dir(entry),
                    }
                )
            elif is_diagram(entry):
                files.append(
                    {
                        "name": entry.name,
                        "path": rel,
                        "kind": "file",
                        "mtime": entry.stat().st_mtime,
                    }
                )
        nodes.extend(dirs)
        nodes.extend(files)
        return nodes

    def read(self, rel: str) -> str:
        path = self._existing_diagram(rel)
        return path.read_text("utf-8")

    def mtime(self, rel: str) -> float:
        return self._existing_diagram(rel).stat().st_mtime

    def templates(self) -> list[TreeNode]:
        folder = self.root / TEMPLATES_DIR
        if not folder.is_dir():
            return []
        return [
            {"name": p.name, "path": self.ws.rel(p), "kind": "file", "mtime": p.stat().st_mtime}
            for p in sorted(folder.iterdir(), key=lambda p: p.name.lower())
            if p.is_file() and is_diagram(p)
        ]

    # ---------- writing ----------

    def write(self, rel: str, content: str) -> float:
        path = self.ws.resolve(rel)
        if not is_diagram(path):
            raise PathError(f"Not a {EXT} file: {rel!r}")
        if not path.parent.is_dir():
            raise PathError(f"Folder does not exist: {self.ws.rel(path.parent)!r}")
        atomic_write_text(path, content)
        stat = path.stat()
        with self._lock:
            self._own_writes[self.ws.rel(path)] = stat.st_mtime_ns
        return stat.st_mtime

    def create_diagram(self, parent: str, name: str, content: str | None = None) -> str:
        folder = self._existing_dir(parent)
        path = unique_path(folder / ensure_diagram_name(name))
        self.write(self.ws.rel(path), content if content is not None else EMPTY_SCENE)
        return self.ws.rel(path)

    def create_folder(self, parent: str, name: str) -> str:
        folder = self._existing_dir(parent)
        path = unique_path(folder / validate_name(name))
        path.mkdir()
        return self.ws.rel(path)

    def rename(self, rel: str, new_name: str) -> str:
        src = self._existing(rel)
        name = ensure_diagram_name(new_name) if src.is_file() else validate_name(new_name)
        dest = src.with_name(name)
        if dest == src:
            return rel
        # Allow case-only renames on case-insensitive APFS.
        if dest.exists() and not os.path.samefile(dest, src):
            raise PathError(f"'{name}' already exists")
        src.rename(dest)
        return self.ws.rel(dest)

    def move(self, rel: str, dest_dir: str) -> str:
        src = self._existing(rel)
        folder = self._existing_dir(dest_dir)
        if src == self.root:
            raise PathError("Cannot move the workspace root")
        if src.is_dir() and (folder == src or folder.is_relative_to(src)):
            raise PathError("Cannot move a folder into itself")
        dest = folder / src.name
        if dest == src:
            return rel
        if dest.exists():
            raise PathError(f"'{src.name}' already exists in the destination")
        shutil.move(src, dest)
        return self.ws.rel(dest)

    def trash(self, rel: str) -> None:
        path = self._existing(rel)
        if path == self.root:
            raise PathError("Cannot delete the workspace root")
        send2trash(path)

    def import_file(self, source: Path, parent: str) -> str:
        """Copy an external .excalidraw file (picked in a dialog) into the workspace."""
        folder = self._existing_dir(parent)
        dest = unique_path(folder / ensure_diagram_name(source.name))
        self.write(self.ws.rel(dest), Path(source).read_text("utf-8"))
        return self.ws.rel(dest)

    # ---------- helpers ----------

    def _existing(self, rel: str) -> Path:
        path = self.ws.resolve(rel)
        if not path.exists():
            raise PathError(f"Not found: {rel!r}")
        return path

    def _existing_dir(self, rel: str) -> Path:
        path = self._existing(rel)
        if not path.is_dir():
            raise PathError(f"Not a folder: {rel!r}")
        return path

    def _existing_diagram(self, rel: str) -> Path:
        path = self._existing(rel)
        if not path.is_file() or not is_diagram(path):
            raise PathError(f"Not a diagram: {rel!r}")
        return path

    def is_own_write(self, rel: str) -> bool:
        """True if the file on disk is exactly what we last wrote (watcher echo)."""
        with self._lock:
            expected = self._own_writes.get(rel)
        if expected is None:
            return False
        try:
            return self.ws.resolve(rel).stat().st_mtime_ns == expected
        except (OSError, PathError):
            return False


class _Handler(FileSystemEventHandler):
    def __init__(self, watcher: WorkspaceWatcher) -> None:
        self.watcher = watcher

    def on_any_event(self, event: FileSystemEvent) -> None:
        if event.event_type in ("opened", "closed", "closed_no_write"):
            return
        for raw in (event.src_path, getattr(event, "dest_path", "")):
            if raw:
                self.watcher.note(Path(str(raw)), event.is_directory)


class WorkspaceWatcher:
    """watchdog observer that batches changes and reports them ~250ms later.

    `on_change(paths, structural)` gets the changed workspace-relative paths of
    diagrams whose content changed on disk (not by us) and whether the tree changed.
    """

    def __init__(
        self,
        manager: WorkspaceManager,
        on_change: Callable[[list[str], bool], Any],
        delay: float = 0.25,
    ) -> None:
        self.manager = manager
        self.on_change = on_change
        self.delay = delay
        self._observer: Any = None
        self._pending: set[Path] = set()
        self._structural = False
        self._lock = threading.Lock()
        self._timer: threading.Timer | None = None

    def start(self) -> None:
        observer = Observer()
        observer.schedule(_Handler(self), str(self.manager.root), recursive=True)
        observer.daemon = True
        observer.start()
        self._observer = observer

    def stop(self) -> None:
        if self._timer:
            self._timer.cancel()
        if self._observer is not None:
            self._observer.stop()
            self._observer.join(timeout=2)
            self._observer = None

    def note(self, path: Path, is_directory: bool) -> None:
        try:
            rel_parts = path.resolve().relative_to(self.manager.root).parts
        except (ValueError, OSError):
            return
        if any(p.startswith(".") or p in IGNORED_DIRS for p in rel_parts[:-1]):
            return
        if is_temp_file(path.name) or path.name.startswith("."):
            return
        if not is_directory and path.suffix != EXT:
            return
        with self._lock:
            self._pending.add(path)
            if is_directory or not path.exists():
                self._structural = True
            if self._timer is None:
                self._timer = threading.Timer(self.delay, self._flush)
                self._timer.daemon = True
                self._timer.start()

    def _flush(self) -> None:
        with self._lock:
            pending, self._pending = self._pending, set()
            structural, self._structural = self._structural, False
            self._timer = None
        changed: list[str] = []
        for path in pending:
            try:
                rel = self.manager.ws.rel(path)
            except PathError:
                continue
            if path.is_file() and path.suffix == EXT:
                if not self.manager.is_own_write(rel):
                    changed.append(rel)
            else:
                structural = True
        # New files show up as content changes; the tree must refresh for them too.
        structural = structural or bool(changed)
        if changed or structural:
            try:
                self.on_change(sorted(changed), structural)
            except Exception:
                log.exception("watcher callback failed")


def wait_until(predicate: Callable[[], bool], timeout: float = 5.0) -> bool:
    """Small polling helper (used by tests)."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return True
        time.sleep(0.05)
    return predicate()
