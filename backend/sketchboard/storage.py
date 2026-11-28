"""Atomic file writes and the workspace path-traversal guard."""

from __future__ import annotations

import contextlib
import os
import tempfile
from pathlib import Path, PurePosixPath


class PathError(ValueError):
    """Raised for any path that is invalid or escapes the workspace."""


def atomic_write_bytes(path: Path, data: bytes) -> None:
    """Write via a temp file in the same directory + fsync + os.replace.

    A crash at any point leaves either the old file or the new one, never a partial file.
    """
    path = Path(path)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        # mkstemp creates 0600; keep the existing file's mode, or use a normal 0644.
        try:
            mode = path.stat().st_mode & 0o777
        except FileNotFoundError:
            mode = 0o644
        os.chmod(tmp, mode)
        os.replace(tmp, path)
    except BaseException:
        with contextlib.suppress(FileNotFoundError):
            os.unlink(tmp)
        raise


def atomic_write_text(path: Path, text: str) -> None:
    atomic_write_bytes(path, text.encode("utf-8"))


def is_temp_file(name: str) -> bool:
    return name.startswith(".") and name.endswith(".tmp")


def validate_name(name: str) -> str:
    """A single path component that is safe to create on disk."""
    name = name.strip()
    if not name or name in {".", ".."}:
        raise PathError("Name cannot be empty")
    if "/" in name or "\\" in name or "\0" in name or ":" in name:
        raise PathError("Name cannot contain / \\ : or NUL")
    if name.startswith("."):
        raise PathError("Name cannot start with '.'")
    if len(name.encode("utf-8")) > 255:
        raise PathError("Name is too long")
    return name


class Workspace:
    """A root directory; every path the UI sends is resolved and checked against it."""

    def __init__(self, root: Path) -> None:
        self.root = Path(root).expanduser().resolve()

    def resolve(self, rel: str) -> Path:
        """Turn a workspace-relative POSIX path into an absolute path inside the root.

        Rejects absolute paths, '..' escapes and symlinks that point outside the root.
        """
        if not isinstance(rel, str) or "\0" in rel:
            raise PathError("Invalid path")
        pure = PurePosixPath(rel)
        if pure.is_absolute() or rel.startswith("~"):
            raise PathError(f"Path must be relative to the workspace: {rel!r}")
        candidate = (self.root / pure).resolve()
        if candidate != self.root and not candidate.is_relative_to(self.root):
            raise PathError(f"Path escapes the workspace: {rel!r}")
        return candidate

    def rel(self, path: Path) -> str:
        """Absolute path inside the workspace -> relative POSIX string ('' for the root)."""
        resolved = Path(path).resolve()
        if resolved != self.root and not resolved.is_relative_to(self.root):
            raise PathError(f"Path is outside the workspace: {path}")
        rel = resolved.relative_to(self.root).as_posix()
        return "" if rel == "." else rel
