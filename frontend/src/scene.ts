import { hashElementsVersion, restore, serializeAsJSON } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";

export interface Scene {
  elements: readonly ExcalidrawElement[];
  appState: Partial<AppState>;
  files: BinaryFiles;
}

/** Parses a .excalidraw file into a scene Excalidraw can load. Throws on invalid data. */
export function parseScene(content: string): Scene {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    throw new Error("File is not valid JSON");
  }
  if (!data || typeof data !== "object" || (data as { type?: unknown }).type !== "excalidraw") {
    throw new Error("Not an Excalidraw file");
  }
  const restored = restore(data as Parameters<typeof restore>[0], null, null, {
    repairBindings: true,
  });
  return {
    elements: restored.elements,
    appState: pickPersistedAppState(restored.appState),
    files: restored.files,
  };
}

/** Standard .excalidraw JSON (type "local" keeps embedded images in the file). */
export function serializeScene(scene: Scene): string {
  return serializeAsJSON(scene.elements, scene.appState, scene.files, "local");
}

/** App state that belongs to the document (saved in the file), not the session. */
export function pickPersistedAppState(appState: Partial<AppState>): Partial<AppState> {
  const keys = ["viewBackgroundColor", "gridSize", "gridStep", "gridModeEnabled"] as const;
  const out: Partial<AppState> = {};
  for (const key of keys) {
    if (appState[key] !== undefined) (out as Record<string, unknown>)[key] = appState[key];
  }
  return out;
}

/** Cheap change fingerprint: element versions + persisted app state + file ids. */
export function sceneHash(scene: Scene): string {
  const st = scene.appState;
  return [
    hashElementsVersion(scene.elements),
    st.viewBackgroundColor,
    st.gridModeEnabled,
    st.gridSize,
    st.gridStep,
    Object.keys(scene.files).length,
  ].join("|");
}

export function displayName(path: string): string {
  const base = path.split("/").pop() ?? path;
  return base.replace(/\.excalidraw$/, "");
}

export function parentDir(path: string): string {
  const i = path.lastIndexOf("/");
  return i === -1 ? "" : path.slice(0, i);
}

export function emptyScene(): Scene {
  return { elements: [], appState: { viewBackgroundColor: "#ffffff" }, files: {} };
}
