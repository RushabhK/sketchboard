from __future__ import annotations

import os
from pathlib import Path

import pytest

from sketchboard import storage
from sketchboard.storage import PathError, Workspace, atomic_write_text, validate_name


def test_atomic_write_creates_and_replaces(tmp_path: Path) -> None:
    target = tmp_path / "a.excalidraw"
    atomic_write_text(target, "one")
    assert target.read_text() == "one"
    atomic_write_text(target, "two")
    assert target.read_text() == "two"
    assert oct(target.stat().st_mode & 0o777) == oct(0o644)
    assert [p.name for p in tmp_path.iterdir()] == ["a.excalidraw"]  # no temp files left


def test_atomic_write_keeps_permissions(tmp_path: Path) -> None:
    target = tmp_path / "a.txt"
    target.write_text("x")
    target.chmod(0o600)
    atomic_write_text(target, "y")
    assert target.stat().st_mode & 0o777 == 0o600


def test_atomic_write_failure_leaves_original_intact(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    target = tmp_path / "a.excalidraw"
    target.write_text("original")

    def boom(src: str, dst: str) -> None:
        raise OSError("disk full")

    monkeypatch.setattr(storage.os, "replace", boom)
    with pytest.raises(OSError, match="disk full"):
        atomic_write_text(target, "new content")
    assert target.read_text() == "original"
    assert [p.name for p in tmp_path.iterdir()] == ["a.excalidraw"]


def test_atomic_write_fsyncs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    synced: list[int] = []
    real = os.fsync
    monkeypatch.setattr(storage.os, "fsync", lambda fd: (synced.append(fd), real(fd)))
    atomic_write_text(tmp_path / "f", "data")
    assert synced


@pytest.mark.parametrize(
    "rel",
    [
        "../outside.excalidraw",
        "a/../../outside.excalidraw",
        "/etc/passwd",
        "~/x.excalidraw",
        "practice/../../x",
        "nul\0byte",
    ],
)
def test_resolve_rejects_traversal(root: Path, rel: str) -> None:
    with pytest.raises(PathError):
        Workspace(root).resolve(rel)


def test_resolve_rejects_symlink_escape(root: Path, tmp_path: Path) -> None:
    outside = tmp_path / "outside"
    outside.mkdir()
    (root / "link").symlink_to(outside, target_is_directory=True)
    with pytest.raises(PathError):
        Workspace(root).resolve("link/secret.excalidraw")


def test_resolve_accepts_inside(root: Path) -> None:
    ws = Workspace(root)
    assert ws.resolve("") == root
    assert ws.resolve("practice/a.excalidraw") == root / "practice" / "a.excalidraw"
    assert ws.resolve("practice/./x/../a.excalidraw") == root / "practice" / "a.excalidraw"
    assert ws.rel(root / "practice" / "a.excalidraw") == "practice/a.excalidraw"
    assert ws.rel(root) == ""


@pytest.mark.parametrize("name", ["", "  ", ".", "..", "a/b", "a\\b", ".hidden", "a:b", "x" * 300])
def test_validate_name_rejects(name: str) -> None:
    with pytest.raises(PathError):
        validate_name(name)


def test_validate_name_strips() -> None:
    assert validate_name("  My Diagram ") == "My Diagram"
