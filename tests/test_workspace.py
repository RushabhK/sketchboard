from __future__ import annotations

import json
import threading
from pathlib import Path

import pytest

from sketchboard.storage import PathError
from sketchboard.workspace import (
    DEFAULT_FOLDERS,
    EMPTY_SCENE,
    WorkspaceManager,
    WorkspaceWatcher,
    wait_until,
)


def test_initialize_creates_default_folders(tmp_path: Path) -> None:
    ws = tmp_path / "Sketchboard"
    assert WorkspaceManager.initialize(ws) is True
    assert sorted(p.name for p in ws.iterdir()) == sorted(DEFAULT_FOLDERS)


def test_initialize_existing_workspace_is_not_fresh(tmp_path: Path) -> None:
    ws = tmp_path / "existing"
    ws.mkdir()
    (ws / "mine.excalidraw").write_text(EMPTY_SCENE)
    assert WorkspaceManager.initialize(ws) is False
    assert not (ws / "practice").exists()


def test_create_save_load(manager: WorkspaceManager, root: Path) -> None:
    rel = manager.create_diagram("practice", "URL shortener")
    assert rel == "practice/URL shortener.excalidraw"
    assert json.loads(manager.read(rel))["type"] == "excalidraw"
    manager.write(rel, '{"type": "excalidraw", "elements": [1]}')
    assert json.loads((root / rel).read_text())["elements"] == [1]


def test_create_uses_unique_names(manager: WorkspaceManager) -> None:
    a = manager.create_diagram("", "Board")
    b = manager.create_diagram("", "Board.excalidraw")
    c = manager.create_folder("", "practice")
    assert (a, b, c) == ("Board.excalidraw", "Board 2.excalidraw", "practice 2")


def test_tree_lists_only_diagrams_and_folders(manager: WorkspaceManager, root: Path) -> None:
    manager.create_diagram("practice", "b")
    manager.create_diagram("practice", "A")
    (root / "notes.txt").write_text("x")
    (root / ".git").mkdir()
    (root / ".hidden.excalidraw").write_text("{}")
    tree = manager.tree()
    assert [n["name"] for n in tree] == ["architecture", "practice", "templates"]
    practice = next(n for n in tree if n["name"] == "practice")
    assert [c["path"] for c in practice["children"]] == [
        "practice/A.excalidraw",
        "practice/b.excalidraw",
    ]


def test_rename_file_and_folder(manager: WorkspaceManager, root: Path) -> None:
    rel = manager.create_diagram("practice", "old")
    assert manager.rename(rel, "new") == "practice/new.excalidraw"
    assert (root / "practice/new.excalidraw").exists()
    assert manager.rename("practice", "drills") == "drills"
    assert (root / "drills/new.excalidraw").exists()


def test_rename_case_only(manager: WorkspaceManager, root: Path) -> None:
    rel = manager.create_diagram("", "board")
    assert manager.rename(rel, "Board") == "Board.excalidraw"
    assert [p.name for p in root.iterdir() if p.is_file()] == ["Board.excalidraw"]


def test_rename_conflict_and_invalid(manager: WorkspaceManager) -> None:
    a = manager.create_diagram("", "a")
    manager.create_diagram("", "b")
    with pytest.raises(PathError, match="already exists"):
        manager.rename(a, "b")
    with pytest.raises(PathError):
        manager.rename(a, "../evil")


def test_move(manager: WorkspaceManager, root: Path) -> None:
    rel = manager.create_diagram("practice", "x")
    assert manager.move(rel, "architecture") == "architecture/x.excalidraw"
    assert manager.move("architecture", "practice") == "practice/architecture"
    assert (root / "practice/architecture/x.excalidraw").exists()


def test_move_rejects_into_self_and_conflicts(manager: WorkspaceManager) -> None:
    sub = manager.create_folder("practice", "sub")
    with pytest.raises(PathError, match="into itself"):
        manager.move("practice", sub)
    with pytest.raises(PathError, match="into itself"):
        manager.move("practice", "practice")
    manager.create_diagram("practice", "x")
    manager.create_diagram("architecture", "x")
    with pytest.raises(PathError, match="already exists"):
        manager.move("practice/x.excalidraw", "architecture")


def test_trash_uses_send2trash(manager: WorkspaceManager, root: Path, trashed: list[Path]) -> None:
    rel = manager.create_diagram("practice", "gone")
    manager.trash(rel)
    manager.trash("architecture")
    assert trashed == [root / rel, root / "architecture"]
    with pytest.raises(PathError):
        manager.trash("")


@pytest.mark.parametrize(
    "call",
    [
        lambda m: m.read("../../etc/passwd"),
        lambda m: m.write("../escape.excalidraw", "{}"),
        lambda m: m.write("/tmp/abs.excalidraw", "{}"),
        lambda m: m.create_diagram("..", "x"),
        lambda m: m.create_folder("../", "x"),
        lambda m: m.rename("practice", "../x"),
        lambda m: m.move("practice", ".."),
        lambda m: m.trash("../"),
        lambda m: m.write("practice/not-a-diagram.txt", "{}"),
    ],
)
def test_operations_reject_paths_outside_workspace(manager: WorkspaceManager, call) -> None:  # type: ignore[no-untyped-def]
    with pytest.raises(PathError):
        call(manager)


def test_templates_listing(manager: WorkspaceManager) -> None:
    manager.create_diagram("templates", "Service Blueprint")
    assert [t["path"] for t in manager.templates()] == ["templates/Service Blueprint.excalidraw"]


def test_watcher_reports_external_changes_and_ignores_own_writes(
    manager: WorkspaceManager, root: Path
) -> None:
    rel = manager.create_diagram("practice", "watched")
    events: list[tuple[list[str], bool]] = []
    lock = threading.Lock()

    def on_change(changed: list[str], structural: bool) -> None:
        with lock:
            events.append((changed, structural))

    watcher = WorkspaceWatcher(manager, on_change, delay=0.1)
    watcher.start()
    try:
        # Our own write: should not be reported as an external content change.
        manager.write(rel, EMPTY_SCENE.replace("[]", "[0]"))
        wait_until(lambda: bool(events), timeout=1.0)
        with lock:
            assert all(rel not in changed for changed, _ in events)
            events.clear()

        # External edit (e.g. Finder, git checkout).
        (root / rel).write_text(EMPTY_SCENE.replace("[]", "[1]"))
        assert wait_until(lambda: any(rel in c for c, _ in events), timeout=5)

        # New folder: structural change.
        with lock:
            events.clear()
        (root / "new-folder").mkdir()
        assert wait_until(lambda: any(s for _, s in events), timeout=5)
    finally:
        watcher.stop()
