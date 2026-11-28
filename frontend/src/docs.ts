// Open documents: scene cache, dirty tracking and saving through Python.
// React subscribes through useSyncExternalStore; scenes live outside React state
// because they are large and change on every pointer move.

import type { AppState } from "@excalidraw/excalidraw/types";
import { useSyncExternalStore } from "react";
import { api } from "./bridge";
import { parseScene, sceneHash, serializeScene, type Scene } from "./scene";

export interface ViewState {
  scrollX: number;
  scrollY: number;
  zoom: AppState["zoom"];
}

export interface DocMeta {
  path: string;
  status: "loading" | "ready" | "error";
  dirty: boolean;
  saving: boolean;
  error?: string;
  /** Changed on disk while we had unsaved edits. */
  conflict?: boolean;
  /** File disappeared on disk. */
  missing?: boolean;
  /** Bumped when the scene is replaced from outside the canvas (reload). */
  revision: number;
}

interface Doc {
  meta: DocMeta;
  scene: Scene | null;
  savedHash: string;
  savedContent: string;
  /** Hash at the last onChange, so the autosave debounce restarts only on real edits. */
  lastHash: string;
  view: ViewState | null;
}

export interface Snapshot {
  tabs: string[];
  active: string | null;
  metas: Record<string, DocMeta>;
}

type SaveStatus = "saved" | "unsaved" | "saving" | "error";

class DocStore {
  private docs = new Map<string, Doc>();
  private tabs: string[] = [];
  private active: string | null = null;
  private listeners = new Set<() => void>();
  private snapshot: Snapshot = { tabs: [], active: null, metas: {} };

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  getSnapshot = () => this.snapshot;

  private emit() {
    const metas: Record<string, DocMeta> = {};
    for (const [path, doc] of this.docs) metas[path] = doc.meta;
    this.snapshot = { tabs: [...this.tabs], active: this.active, metas };
    this.listeners.forEach((fn) => fn());
    void api.set_dirty(Object.values(metas).some((m) => m.dirty)).catch(() => {});
  }

  private patch(path: string, changes: Partial<DocMeta>) {
    const doc = this.docs.get(path);
    if (!doc) return;
    doc.meta = { ...doc.meta, ...changes };
    this.emit();
  }

  get activePath() {
    return this.active;
  }

  scene(path: string): Scene | null {
    return this.docs.get(path)?.scene ?? null;
  }

  view(path: string): ViewState | null {
    return this.docs.get(path)?.view ?? null;
  }

  isOpen(path: string) {
    return this.docs.has(path);
  }

  /** Opens (or focuses) a diagram tab. */
  async open(path: string, activate = true): Promise<void> {
    if (!this.docs.has(path)) {
      this.docs.set(path, {
        meta: { path, status: "loading", dirty: false, saving: false, revision: 0 },
        scene: null,
        savedHash: "",
        savedContent: "",
        lastHash: "",
        view: null,
      });
      this.tabs.push(path);
      if (activate) this.active = path;
      this.emit();
      await this.load(path);
    } else if (activate) {
      this.active = path;
      this.emit();
    }
  }

  private async load(path: string) {
    try {
      const { content } = await api.read_diagram(path);
      const scene = parseScene(content);
      const doc = this.docs.get(path);
      if (!doc) return;
      doc.scene = scene;
      doc.savedHash = sceneHash(scene);
      doc.lastHash = doc.savedHash;
      doc.savedContent = content;
      this.patch(path, { status: "ready", dirty: false, conflict: false, missing: false, error: undefined, revision: doc.meta.revision + 1 });
    } catch (err) {
      this.patch(path, { status: "error", error: (err as Error).message });
    }
  }

  /** Reload from disk, discarding local edits. */
  reload(path: string) {
    return this.load(path);
  }

  setActive(path: string | null) {
    if (path !== null && !this.docs.has(path)) return;
    this.active = path;
    this.emit();
  }

  /** Called from the canvas onChange. */
  update(path: string, scene: Scene, view: ViewState) {
    const doc = this.docs.get(path);
    if (!doc || doc.meta.status !== "ready") return;
    doc.scene = scene;
    doc.view = view;
    const hash = sceneHash(scene);
    const changed = hash !== doc.lastHash;
    doc.lastHash = hash;
    const dirty = hash !== doc.savedHash;
    if (dirty !== doc.meta.dirty) this.patch(path, { dirty });
    // onChange also fires for pointer moves, scrolling, selection…: only edits count.
    if (dirty && changed) this.onDirty(path);
  }

  /** Hook for autosave (set by the app). */
  onDirty: (path: string) => void = () => {};

  async save(path: string): Promise<boolean> {
    const doc = this.docs.get(path);
    if (!doc || !doc.scene || doc.meta.status !== "ready") return false;
    if (doc.meta.saving) {
      // A save is in flight; retry once it finishes so the latest edits are written.
      await this.whenSaved(path);
      return this.save(path);
    }
    const scene = doc.scene;
    const hash = sceneHash(scene);
    const content = serializeScene(scene);
    if (content === doc.savedContent && !doc.meta.missing) {
      doc.savedHash = hash;
      this.patch(path, { dirty: false });
      return true;
    }
    this.patch(path, { saving: true });
    try {
      await api.write_diagram(path, content);
      doc.savedContent = content;
      doc.savedHash = hash;
      const stillDirty = doc.scene ? sceneHash(doc.scene) !== hash : false;
      this.patch(path, { saving: false, dirty: stillDirty, error: undefined, conflict: false, missing: false });
      return true;
    } catch (err) {
      this.patch(path, { saving: false, error: (err as Error).message });
      return false;
    }
  }

  private whenSaved(path: string): Promise<void> {
    return new Promise((resolve) => {
      const check = () => {
        if (!this.docs.get(path)?.meta.saving) {
          unsub();
          resolve();
        }
      };
      const unsub = this.subscribe(check);
      check();
    });
  }

  async saveAll(): Promise<void> {
    const dirty = [...this.docs.values()].filter((d) => d.meta.dirty).map((d) => d.meta.path);
    await Promise.all(dirty.map((p) => this.save(p)));
  }

  /** Closes a tab, saving it first if it has edits. */
  async close(path: string): Promise<void> {
    const doc = this.docs.get(path);
    if (!doc) return;
    if (doc.meta.dirty && !(await this.save(path))) {
      if (!window.confirm(`“${path}” could not be saved (${doc.meta.error}). Close anyway and lose the changes?`)) return;
    }
    const idx = this.tabs.indexOf(path);
    this.tabs = this.tabs.filter((p) => p !== path);
    this.docs.delete(path);
    if (this.active === path) this.active = this.tabs[Math.min(idx, this.tabs.length - 1)] ?? null;
    this.emit();
  }

  /** After a rename/move: re-key open docs whose path starts with `from`. */
  rename(from: string, to: string) {
    const map = (p: string) => (p === from ? to : p.startsWith(from + "/") ? to + p.slice(from.length) : p);
    const next = new Map<string, Doc>();
    for (const [path, doc] of this.docs) {
      const np = map(path);
      doc.meta = { ...doc.meta, path: np };
      next.set(np, doc);
    }
    this.docs = next;
    this.tabs = this.tabs.map(map);
    if (this.active) this.active = map(this.active);
    this.emit();
  }

  /** After a delete: drop open docs at or under `prefix` (no save). */
  forget(prefix: string) {
    const gone = (p: string) => p === prefix || p.startsWith(prefix + "/");
    for (const path of [...this.docs.keys()]) if (gone(path)) this.docs.delete(path);
    const idx = this.active ? this.tabs.indexOf(this.active) : -1;
    this.tabs = this.tabs.filter((p) => !gone(p));
    if (this.active && gone(this.active)) this.active = this.tabs[Math.max(0, idx - 1)] ?? null;
    this.emit();
  }

  /** The file changed on disk (not by us). */
  async externalChange(path: string) {
    const doc = this.docs.get(path);
    if (!doc) return;
    if (doc.meta.dirty || doc.meta.saving) {
      this.patch(path, { conflict: true });
      return;
    }
    try {
      const { content } = await api.read_diagram(path);
      if (content === doc.savedContent) return;
    } catch {
      this.patch(path, { missing: true });
      return;
    }
    await this.load(path);
  }

  markMissing(path: string) {
    this.patch(path, { missing: true });
  }

  tabList() {
    return [...this.tabs];
  }

  status(path: string | null): SaveStatus | null {
    const meta = path ? this.docs.get(path)?.meta : undefined;
    if (!meta || meta.status !== "ready") return null;
    if (meta.saving) return "saving";
    if (meta.error) return "error";
    return meta.dirty ? "unsaved" : "saved";
  }
}

export const docs = new DocStore();

export function useDocs(): Snapshot {
  return useSyncExternalStore(docs.subscribe, docs.getSnapshot);
}
