"""Native macOS menu bar built directly with AppKit (pywebview menus lack shortcuts).

Shortcuts are menu key equivalents. WKWebView offers every key event to the page
first and hands unhandled ones back to the menu, so Excalidraw keeps its own
shortcuts (Cmd+Z, Cmd+C …). Sketchboard shortcuts that Excalidraw would consume
(e.g. Shift+Cmd+E) are also caught by the UI itself (frontend/src/shortcuts.ts).
"""

from __future__ import annotations

import threading
from typing import TYPE_CHECKING, Any

import AppKit
import objc
from Foundation import NSObject
from PyObjCTools import AppHelper

from . import APP_NAME

if TYPE_CHECKING:
    from .api import Api

CMD = AppKit.NSEventModifierFlagCommand
SHIFT = AppKit.NSEventModifierFlagShift
OPT = AppKit.NSEventModifierFlagOption
CTRL = AppKit.NSEventModifierFlagControl

# (title, action, key, modifiers). action is a UI action id, "-" a separator,
# or "sel:<selector>" for a standard Cocoa responder action.
Item = tuple[str, str, str, int]
SEP: Item = ("", "-", "", 0)

MENUS: list[tuple[str, list[Item]]] = [
    (
        "File",
        [
            ("New Diagram", "new-diagram", "n", CMD),
            ("New from Template…", "new-from-template", "n", CMD | SHIFT),
            ("New Folder", "new-folder", "n", CMD | OPT),
            SEP,
            ("Open / Import…", "import", "o", CMD),
            SEP,
            ("Save", "save", "s", CMD),
            ("Close Tab", "close-tab", "w", CMD),
            SEP,
            ("Reveal in Finder", "reveal", "r", CMD | SHIFT),
            ("Change Workspace…", "change-workspace", "", 0),
        ],
    ),
    (
        "Edit",
        [
            ("Undo", "undo", "z", CMD),
            ("Redo", "redo", "z", CMD | SHIFT),
            SEP,
            ("Cut", "sel:cut:", "x", CMD),
            ("Copy", "sel:copy:", "c", CMD),
            ("Paste", "sel:paste:", "v", CMD),
            ("Select All", "sel:selectAll:", "a", CMD),
            SEP,
            ("Two-Sided Arrows", "two-sided-arrows", "a", CMD | SHIFT),
            SEP,
            ("Find Diagram…", "find", "f", CMD | SHIFT),
        ],
    ),
    (
        "View",
        [
            ("Toggle Sidebar", "toggle-sidebar", "s", CMD | CTRL),
            ("Toggle Dark Mode", "toggle-theme", "", 0),
            ("Toggle Grid", "toggle-grid", "", 0),
            SEP,
            ("Next Tab", "next-tab", "\t", CTRL),
            ("Previous Tab", "prev-tab", "\t", CTRL | SHIFT),
            SEP,
            ("Practice Timer: 45 min", "timer-45", "", 0),
            ("Practice Timer: 60 min", "timer-60", "", 0),
            ("Stop Timer", "timer-stop", "", 0),
            SEP,
            ("Enter Full Screen", "sel:toggleFullScreen:", "f", CMD | CTRL),
        ],
    ),
    (
        "Export",
        [
            ("Export…", "export-dialog", "e", CMD | SHIFT),
            SEP,
            ("Export as PNG…", "export-png", "", 0),
            ("Export as JPEG…", "export-jpeg", "", 0),
            ("Export as SVG…", "export-svg", "", 0),
            ("Export as PDF…", "export-pdf", "", 0),
            ("Export as .excalidraw…", "export-excalidraw", "", 0),
            SEP,
            ("Copy as PNG", "copy-png", "c", CMD | SHIFT),
        ],
    ),
    (
        "Window",
        [
            ("Minimize", "sel:performMiniaturize:", "m", CMD),
            ("Zoom", "sel:performZoom:", "", 0),
            SEP,
            ("Bring All to Front", "sel:arrangeInFront:", "", 0),
        ],
    ),
]


class SBMenuTarget(NSObject):  # type: ignore[misc]
    """Receives clicks for custom menu items and forwards the action id to the UI."""

    api: Any = None

    def initWithApi_(self, api: Any) -> Any:
        self = objc.super(SBMenuTarget, self).init()
        if self is None:
            return None
        self.api = api
        return self

    def menuAction_(self, sender: Any) -> None:
        action = str(sender.representedObject())
        threading.Thread(target=self.api._menu, args=(action,), daemon=True).start()

    def settings_(self, sender: Any) -> None:
        threading.Thread(target=self.api._menu, args=("settings",), daemon=True).start()


_target: Any = None  # keep a strong reference for the app's lifetime


def _add(menu: Any, item: Item) -> None:
    title, action, key, mods = item
    if action == "-":
        menu.addItem_(AppKit.NSMenuItem.separatorItem())
        return
    if action.startswith("sel:"):
        mi = AppKit.NSMenuItem.alloc().initWithTitle_action_keyEquivalent_(title, action[4:], key)
    else:
        mi = AppKit.NSMenuItem.alloc().initWithTitle_action_keyEquivalent_(
            title, "menuAction:", key
        )
        mi.setTarget_(_target)
        mi.setRepresentedObject_(action)
    if key:
        mi.setKeyEquivalentModifierMask_(mods)
    menu.addItem_(mi)


def _app_menu() -> Any:
    menu = AppKit.NSMenu.alloc().initWithTitle_(APP_NAME)
    menu.addItemWithTitle_action_keyEquivalent_(
        f"About {APP_NAME}", "orderFrontStandardAboutPanel:", ""
    )
    menu.addItem_(AppKit.NSMenuItem.separatorItem())
    settings = menu.addItemWithTitle_action_keyEquivalent_("Settings…", "settings:", ",")
    settings.setTarget_(_target)
    menu.addItem_(AppKit.NSMenuItem.separatorItem())
    services = AppKit.NSMenu.alloc().init()
    menu.addItemWithTitle_action_keyEquivalent_("Services", None, "").setSubmenu_(services)
    AppKit.NSApplication.sharedApplication().setServicesMenu_(services)
    menu.addItem_(AppKit.NSMenuItem.separatorItem())
    menu.addItemWithTitle_action_keyEquivalent_(f"Hide {APP_NAME}", "hide:", "h")
    other = menu.addItemWithTitle_action_keyEquivalent_(
        "Hide Others", "hideOtherApplications:", "h"
    )
    other.setKeyEquivalentModifierMask_(CMD | OPT)
    menu.addItemWithTitle_action_keyEquivalent_("Show All", "unhideAllApplications:", "")
    menu.addItem_(AppKit.NSMenuItem.separatorItem())
    menu.addItemWithTitle_action_keyEquivalent_(f"Quit {APP_NAME}", "terminate:", "q")
    return menu


def build_main_menu(api: Api) -> Any:
    global _target
    _target = SBMenuTarget.alloc().initWithApi_(api)
    app = AppKit.NSApplication.sharedApplication()
    main = AppKit.NSMenu.alloc().init()

    app_item = AppKit.NSMenuItem.alloc().init()
    app_item.setSubmenu_(_app_menu())
    main.addItem_(app_item)

    for title, items in MENUS:
        submenu = AppKit.NSMenu.alloc().initWithTitle_(title)
        for item in items:
            _add(submenu, item)
        top = AppKit.NSMenuItem.alloc().initWithTitle_action_keyEquivalent_(title, None, "")
        top.setSubmenu_(submenu)
        main.addItem_(top)
        if title == "Window":
            app.setWindowsMenu_(submenu)
    return main


def install_menu(api: Api) -> None:
    """Called from pywebview's start() thread; menu work must happen on the main thread."""

    def install() -> None:
        AppKit.NSApplication.sharedApplication().setMainMenu_(build_main_menu(api))

    AppHelper.callAfter(install)
