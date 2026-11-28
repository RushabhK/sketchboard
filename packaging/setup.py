"""py2app build for Sketchboard.app.  Run via `make package` (from packaging/, which has
no pyproject.toml: py2app refuses to build projects that declare dependencies there)."""

from __future__ import annotations

import sys
from pathlib import Path

from setuptools import setup

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from sketchboard import __version__

ROOT = Path(__file__).resolve().parents[1]
STAGED_UI = ROOT / "build" / "staging" / "frontend"  # copy of frontend/dist (see Makefile)

PLIST = {
    "CFBundleName": "Sketchboard",
    "CFBundleDisplayName": "Sketchboard",
    "CFBundleIdentifier": "dev.sketchboard.app",
    "CFBundleShortVersionString": __version__,
    "CFBundleVersion": __version__,
    "LSMinimumSystemVersion": "13.0",
    "LSApplicationCategoryType": "public.app-category.productivity",
    "NSHighResolutionCapable": True,
    "NSRequiresAquaSystemAppearance": False,
    "NSHumanReadableCopyright": "Personal use.",
    # Double-clicking a .excalidraw file in Finder opens Sketchboard.
    "CFBundleDocumentTypes": [
        {
            "CFBundleTypeName": "Excalidraw Diagram",
            "CFBundleTypeRole": "Editor",
            "LSHandlerRank": "Owner",
            "LSItemContentTypes": ["dev.sketchboard.excalidraw"],
            "CFBundleTypeExtensions": ["excalidraw"],
            "CFBundleTypeIconFile": "Sketchboard.icns",
        }
    ],
    "UTExportedTypeDeclarations": [
        {
            "UTTypeIdentifier": "dev.sketchboard.excalidraw",
            "UTTypeDescription": "Excalidraw Diagram",
            "UTTypeConformsTo": ["public.json", "public.data"],
            "UTTypeIconFile": "Sketchboard.icns",
            "UTTypeTagSpecification": {
                "public.filename-extension": ["excalidraw"],
                "public.mime-type": ["application/vnd.excalidraw+json"],
            },
        }
    ],
}

OPTIONS = {
    "argv_emulation": False,  # open-document events are handled by the app delegate
    "iconfile": str(ROOT / "packaging" / "Sketchboard.icns"),
    "plist": PLIST,
    "packages": [
        "sketchboard",
        "webview",
        "watchdog",
        "send2trash",
        "PIL",
        "reportlab",
        "svglib",
        "fontTools",
        "lxml",
        "tinycss2",
        "cssselect2",
        "bottle",
        "proxy_tools",
    ],
    "includes": [
        "brotli",
        "objc",
        "AppKit",
        "Foundation",
        "WebKit",
        "Quartz",
        "Security",
        "UniformTypeIdentifiers",
    ],
    "excludes": ["tkinter", "pytest", "mypy", "ruff", "setuptools", "pip", "IPython"],
    "resources": [str(STAGED_UI)],
    "optimize": 0,  # optimize>0 hits a py2app/setuptools spawn() incompatibility
}

setup(
    name="Sketchboard",
    version=__version__,
    app=["Sketchboard.py"],
    options={"py2app": OPTIONS},
)
