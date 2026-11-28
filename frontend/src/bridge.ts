// Typed wrapper around window.pywebview.api (the Python js_api object) and the
// event channel Python uses to push updates (window.__sb.emit).

export interface TreeNode {
  name: string;
  path: string; // workspace-relative POSIX path
  kind: "dir" | "file";
  mtime?: number;
  children?: TreeNode[];
}

export interface InitState {
  version: string;
  workspace: string | null;
  defaultWorkspace: string;
  freshWorkspace: boolean;
  openTabs: string[];
  activeTab: string | null;
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  exportScale: number;
  exportBackground: boolean;
  theme: "light" | "dark";
  pendingOpen: string[];
}

export interface WorkspaceChoice {
  workspace: string;
  fresh: boolean;
}

export type ExportKind = "png" | "jpeg" | "svg" | "pdf" | "excalidraw";

export interface ExportPayload {
  text?: string; // svg / excalidraw JSON
  png?: string; // base64 PNG (png, jpeg, pdf raster fallback)
  rasterScale?: number;
}

export interface ExportResult {
  path: string;
  method: string;
}

export interface ImportedImage {
  name: string;
  mime: string;
  dataURL: string;
}

export interface Prefs {
  sidebarCollapsed?: boolean;
  sidebarWidth?: number;
  exportScale?: number;
  exportBackground?: boolean;
  theme?: "light" | "dark";
}

/** Mirrors backend/sketchboard/api.py — keep in sync. */
interface PyApi {
  init(): Promise<InitState>;
  log(level: string, message: string): Promise<void>;
  set_dirty(dirty: boolean): Promise<void>;
  flushed(): Promise<void>;
  choose_workspace(): Promise<WorkspaceChoice | null>;
  use_default_workspace(): Promise<WorkspaceChoice>;
  save_session(openTabs: string[], activeTab: string | null): Promise<void>;
  save_prefs(prefs: Prefs): Promise<void>;
  reveal(rel: string): Promise<void>;
  list_tree(): Promise<TreeNode[]>;
  read_diagram(rel: string): Promise<{ content: string; mtime: number }>;
  write_diagram(rel: string, content: string): Promise<{ mtime: number }>;
  create_diagram(parent: string, name: string, content: string | null): Promise<string>;
  create_folder(parent: string, name: string): Promise<string>;
  rename(rel: string, newName: string): Promise<string>;
  move(rel: string, destDir: string): Promise<string>;
  trash(rel: string): Promise<void>;
  list_templates(): Promise<TreeNode[]>;
  load_library(): Promise<string | null>;
  save_library(content: string): Promise<void>;
  import_dialog(destDir: string): Promise<{ diagrams: string[]; images: ImportedImage[] } | null>;
  export(kind: ExportKind, suggestedName: string, data: ExportPayload): Promise<ExportResult | null>;
  copy_png(pngBase64: string): Promise<void>;
}

export type MenuAction = string;

export interface BridgeEvents {
  "fs-changed": { changed: string[]; structural: boolean };
  menu: { action: MenuAction };
  "open-files": { paths: string[] };
  flush: Record<string, never>;
}

declare global {
  interface Window {
    pywebview?: { api: PyApi };
    __sb?: { emit: (event: string, payload: unknown) => void };
    EXCALIDRAW_ASSET_PATH?: string | string[];
    EXCALIDRAW_EXPORT_SOURCE?: string;
  }
}

type Listener<K extends keyof BridgeEvents> = (payload: BridgeEvents[K]) => void;
const listeners = new Map<string, Set<(payload: unknown) => void>>();

window.__sb = {
  emit(event, payload) {
    listeners.get(event)?.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.error(`handler for ${event} failed`, err);
      }
    });
  },
};

export function on<K extends keyof BridgeEvents>(event: K, fn: Listener<K>): () => void {
  let set = listeners.get(event);
  if (!set) listeners.set(event, (set = new Set()));
  const handler = fn as (payload: unknown) => void;
  set.add(handler);
  return () => void set.delete(handler);
}

let readyPromise: Promise<PyApi> | null = null;

/** Resolves once pywebview has injected window.pywebview.api. */
export function ready(): Promise<PyApi> {
  readyPromise ??= new Promise((resolve, reject) => {
    if (window.pywebview?.api) return resolve(window.pywebview.api);
    const timeout = setTimeout(
      () => reject(new Error("Python bridge not available (open the app, not the browser)")),
      15000,
    );
    window.addEventListener(
      "pywebviewready",
      () => {
        clearTimeout(timeout);
        resolve(window.pywebview!.api);
      },
      { once: true },
    );
  });
  return readyPromise;
}

/** Normalizes pywebview rejections (which may be objects) into Errors. */
function toError(err: unknown): Error {
  if (err instanceof Error) return err;
  if (err && typeof err === "object" && "message" in err) {
    return new Error(String((err as { message: unknown }).message));
  }
  return new Error(String(err));
}

/** Proxy so callers write `api.read_diagram(path)` and get typed, normalized promises. */
export const api: PyApi = new Proxy({} as PyApi, {
  get(_target, prop: string) {
    return async (...args: unknown[]) => {
      const py = await ready();
      const fn = (py as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[prop];
      if (!fn) throw new Error(`Unknown bridge method ${prop}`);
      try {
        return await fn(...args);
      } catch (err) {
        throw toError(err);
      }
    };
  },
});

// Forward uncaught UI errors and console.error to the Python log (visible in the terminal).
function forwardLogs() {
  const send = (level: string, parts: unknown[]) => {
    const msg = parts
      .map((p) => (p instanceof Error ? `${p.message}\n${p.stack ?? ""}` : typeof p === "string" ? p : safeJson(p)))
      .join(" ");
    void ready()
      .then((py) => py.log(level, msg))
      .catch(() => {});
  };
  const origError = console.error.bind(console);
  const origWarn = console.warn.bind(console);
  console.error = (...a: unknown[]) => {
    origError(...a);
    send("error", a);
  };
  console.warn = (...a: unknown[]) => {
    origWarn(...a);
    send("warning", a);
  };
  window.addEventListener("error", (e) => send("error", [e.message, `${e.filename}:${e.lineno}`]));
  window.addEventListener("unhandledrejection", (e) => send("error", ["unhandled rejection", e.reason]));
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

forwardLogs();
