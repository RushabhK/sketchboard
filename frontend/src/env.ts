// Globals Excalidraw reads at module load. Imported first in main.tsx, because
// ES imports are hoisted above any statement in the importing module.

// Fonts load from the copy bundled next to index.html (no CDN).
window.EXCALIDRAW_ASSET_PATH = new URL("./", window.location.href).href;
// Written as "source" in saved .excalidraw files.
window.EXCALIDRAW_EXPORT_SOURCE = "sketchboard";

export {};
