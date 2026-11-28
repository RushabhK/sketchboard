"""Persistent app configuration in ~/Library/Application Support/Sketchboard/."""

from __future__ import annotations

import json
import logging
import os
from dataclasses import asdict, dataclass, field, fields
from pathlib import Path
from typing import Any

from . import APP_NAME
from .storage import atomic_write_text

log = logging.getLogger(__name__)

DEFAULT_WORKSPACE = Path(os.environ.get("SKETCHBOARD_DEFAULT_WORKSPACE") or Path.home() / APP_NAME)


def support_dir() -> Path:
    """Application Support directory (overridable for tests via SKETCHBOARD_SUPPORT_DIR)."""
    override = os.environ.get("SKETCHBOARD_SUPPORT_DIR")
    base = (
        Path(override) if override else Path.home() / "Library" / "Application Support" / APP_NAME
    )
    base.mkdir(parents=True, exist_ok=True)
    return base


@dataclass
class Config:
    workspace: str | None = None
    open_tabs: list[str] = field(default_factory=list)
    active_tab: str | None = None
    sidebar_collapsed: bool = False
    sidebar_width: int = 260
    last_export_dir: str | None = None
    export_scale: int = 2
    export_background: bool = True
    theme: str = "light"

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Config:
        known = {f.name for f in fields(cls)}
        return cls(**{k: v for k, v in data.items() if k in known})


class ConfigStore:
    """Loads and saves the JSON config file. Unknown keys are dropped, bad files reset."""

    def __init__(self, path: Path | None = None) -> None:
        self.path = path or support_dir() / "config.json"
        self.config = self._load()

    def _load(self) -> Config:
        try:
            raw = json.loads(self.path.read_text("utf-8"))
            if isinstance(raw, dict):
                return Config.from_dict(raw)
        except FileNotFoundError:
            pass
        except (OSError, ValueError, TypeError) as exc:
            log.warning("Ignoring unreadable config %s: %s", self.path, exc)
        return Config()

    def save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        atomic_write_text(self.path, json.dumps(asdict(self.config), indent=2))

    def update(self, **changes: Any) -> Config:
        for key, value in changes.items():
            if not hasattr(self.config, key):
                raise KeyError(key)
            setattr(self.config, key, value)
        self.save()
        return self.config
