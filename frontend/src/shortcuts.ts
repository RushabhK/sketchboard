// Sketchboard's own shortcuts, caught in the capture phase before Excalidraw sees them.
// The native menu shows the same key equivalents; because the page consumes the
// event here, WKWebView does not also hand it to the menu (no double firing).
// Plain ⌘S/⌘N/⌘O/⌘W are left to the menu: Excalidraw ignores them.

interface Shortcut {
  key: string; // KeyboardEvent.key, lower-case
  cmd?: boolean;
  shift?: boolean;
  alt?: boolean;
  ctrl?: boolean;
  action: string;
}

const SHORTCUTS: Shortcut[] = [
  { key: "e", cmd: true, shift: true, action: "export-dialog" },
  { key: "c", cmd: true, shift: true, action: "copy-png" },
  { key: "n", cmd: true, shift: true, action: "new-from-template" },
  { key: "n", cmd: true, alt: true, action: "new-folder" },
  { key: "r", cmd: true, shift: true, action: "reveal" },
  { key: "f", cmd: true, shift: true, action: "find" },
  { key: "a", cmd: true, shift: true, action: "two-sided-arrows" },
  { key: "s", cmd: true, ctrl: true, action: "toggle-sidebar" },
  { key: "tab", ctrl: true, action: "next-tab" },
  { key: "tab", ctrl: true, shift: true, action: "prev-tab" },
];

/** ⌥ changes e.key on macOS (⌥N = "˜"), so match letters by physical key code. */
function keyOf(e: KeyboardEvent): string {
  if (e.code.startsWith("Key")) return e.code.slice(3).toLowerCase();
  return e.key.toLowerCase();
}

export function installShortcuts(run: (action: string) => void): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    const k = keyOf(e);
    const hit = SHORTCUTS.find(
      (s) =>
        s.key === k &&
        !!s.cmd === e.metaKey &&
        !!s.shift === e.shiftKey &&
        !!s.alt === e.altKey &&
        !!s.ctrl === e.ctrlKey,
    );
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    run(hit.action);
  };
  window.addEventListener("keydown", onKeyDown, true);
  return () => window.removeEventListener("keydown", onKeyDown, true);
}
