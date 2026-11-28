from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest

from sketchboard.workspace import WorkspaceManager


@pytest.fixture(autouse=True)
def _isolated_support_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Never touch the real ~/Library/Application Support/Sketchboard in tests."""
    monkeypatch.setenv("SKETCHBOARD_SUPPORT_DIR", str(tmp_path / "support"))


@pytest.fixture
def root(tmp_path: Path) -> Path:
    ws = tmp_path / "ws"
    WorkspaceManager.initialize(ws)
    return ws.resolve()


@pytest.fixture
def manager(root: Path) -> Iterator[WorkspaceManager]:
    yield WorkspaceManager(root)


@pytest.fixture
def trashed(monkeypatch: pytest.MonkeyPatch) -> list[Path]:
    """Capture send2trash calls instead of filling the real Trash."""
    calls: list[Path] = []

    def fake(path: Path) -> None:
        calls.append(Path(path))
        import shutil

        if Path(path).is_dir():
            shutil.rmtree(path)
        else:
            Path(path).unlink()

    monkeypatch.setattr("sketchboard.workspace.send2trash", fake)
    return calls
