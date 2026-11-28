import type { ExcalidrawImperativeAPI, LibraryItems } from "@excalidraw/excalidraw/types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, on, type InitState, type TreeNode } from "./bridge";
import { Canvas, type Theme } from "./components/Canvas";
import { Onboarding } from "./components/Onboarding";
import { Sidebar, type SidebarActions } from "./components/Sidebar";
import { Dropdown } from "./components/Dropdown";
import { ExportDialog } from "./components/ExportDialog";
import { Settings } from "./components/Settings";
import { TabBar } from "./components/TabBar";
import { TemplatePicker } from "./components/TemplatePicker";
import { Timer } from "./components/Timer";
import { defaultLibrary, parseLibrary, serializeLibrary } from "./library";
import { STARTER_TEMPLATE_NAME, greenfieldTemplate } from "./templates";
import { ExportIcon, GearIcon, TemplateIcon } from "./components/icons";
import { copyPng, exportDiagram, hasSelection, selectionOf, type ExportOptions } from "./exporter";
import { insertImages } from "./images";
import { installShortcuts } from "./shortcuts";
import { toggleTwoSidedArrows } from "./arrows";
import { SidebarIcon } from "./components/icons";
import { docs, useDocs } from "./docs";
import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import { displayName, parentDir } from "./scene";

// StrictMode mounts effects twice in dev; the Python init must run once.
let initPromise: Promise<InitState> | null = null;
const initOnce = () => (initPromise ??= api.init());

const AUTOSAVE_MS = 1000;

interface Toast {
  id: number;
  text: string;
  kind: "info" | "error";
}

export default function App() {
  const [init, setInit] = useState<InitState | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<string | null>(null);
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [theme, setTheme] = useState<Theme>("light");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(260);
  const [selected, setSelected] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [exportDialog, setExportDialog] = useState<ExportOptions | null>(null);
  const [templatePicker, setTemplatePicker] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [library, setLibrary] = useState<LibraryItems | null>(null);
  const [timer, setTimer] = useState<{ endsAt: number; minutes: number } | null>(null);
  const timerDone = useRef(false);
  const exportPrefs = useRef({ scale: 2 as 1 | 2 | 3, background: true });
  const excalidrawApi = useRef<ExcalidrawImperativeAPI | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const snap = useDocs();
  // Handles for the end-to-end probe scripts (see backend/sketchboard/app.py run_probe).
  (window as unknown as Record<string, unknown>).__sbDebug = { docs, excalidrawApi, convertToExcalidrawElements };
  const activeMeta = snap.active ? snap.metas[snap.active] : undefined;

  const toast = useCallback((text: string, kind: Toast["kind"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6000 : 3000);
  }, []);
  const fail = useCallback((err: unknown) => toast((err as Error).message ?? String(err), "error"), [toast]);

  const refreshTree = useCallback(async () => {
    try {
      setTree(await api.list_tree());
    } catch (err) {
      fail(err);
    }
  }, [fail]);

  // ---------------------------------------------------------------- autosave
  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    docs.onDirty = (path) => {
      clearTimeout(timers.get(path));
      timers.set(
        path,
        setTimeout(() => {
          timers.delete(path);
          void docs.save(path);
        }, AUTOSAVE_MS),
      );
    };
    return () => timers.forEach(clearTimeout);
  }, []);

  // Persist open tabs so they come back on relaunch.
  const sessionKey = `${snap.tabs.join("\n")}|${snap.active}`;
  useEffect(() => {
    if (!init || !workspace) return;
    const t = setTimeout(() => void api.save_session(snap.tabs, snap.active).catch(() => {}), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey, init, workspace]);

  // ---------------------------------------------------------------- watcher
  useEffect(() => {
    const offFs = on("fs-changed", async ({ changed, structural }) => {
      if (structural) {
        const next = await api.list_tree().catch(() => null);
        if (next) {
          setTree(next);
          const exists = new Set(allFiles(next));
          for (const p of docs.tabList()) {
            if (!exists.has(p)) docs.markMissing(p);
            else if (docs.getSnapshot().metas[p]?.missing) void docs.externalChange(p);
          }
        }
      }
      for (const p of changed) if (docs.isOpen(p)) void docs.externalChange(p);
    });
    const offOpen = on("open-files", ({ paths }) => {
      void refreshTree();
      paths.forEach((p, i) => void docs.open(p, i === paths.length - 1));
    });
    return () => {
      offFs();
      offOpen();
    };
  }, [refreshTree]);

  // ---------------------------------------------------------------- boot
  useEffect(() => {
    initOnce().then(
      (state) => {
        setInit(state);
        setSidebarCollapsed(state.sidebarCollapsed);
        setSidebarWidth(state.sidebarWidth);
        setTheme(state.theme);
        exportPrefs.current = {
          scale: ([1, 2, 3].includes(state.exportScale) ? state.exportScale : 2) as 1 | 2 | 3,
          background: state.exportBackground,
        };
        void loadLibrary().then(setLibrary);
        if (state.workspace) {
          setWorkspace(state.workspace);
          if (state.freshWorkspace) void seedTemplates();
          void restoreSession(state);
        }
      },
      (err: Error) => setBootError(err.message),
    );
  }, []);

  useEffect(() => {
    if (workspace) void refreshTree();
  }, [workspace, refreshTree]);

  // Light by default; the user's dark/light choice is remembered in the config.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    if (init) void api.save_prefs({ theme }).catch(() => {});
  }, [theme, init]);

  const themeRef = useRef(theme);
  themeRef.current = theme;
  const applyTheme = useCallback((next: Theme) => {
    excalidrawApi.current?.updateScene({ appState: { theme: next } });
    setTheme(next);
  }, []);

  // ---------------------------------------------------------------- file actions
  const openDiagram = useCallback((path: string) => void docs.open(path), []);

  const newDiagram = useCallback(
    async (parent: string) => {
      try {
        const path = await api.create_diagram(parent, "Untitled", null);
        await refreshTree();
        await docs.open(path);
        setSelected(path);
        setRenaming(path);
        if (sidebarCollapsed) setSidebarCollapsed(false);
      } catch (err) {
        fail(err);
      }
    },
    [refreshTree, fail, sidebarCollapsed],
  );

  const newFolder = useCallback(
    async (parent: string) => {
      try {
        const path = await api.create_folder(parent, "New Folder");
        await refreshTree();
        setSelected(path);
        setRenaming(path);
      } catch (err) {
        fail(err);
      }
    },
    [refreshTree, fail],
  );

  const sidebarActions: SidebarActions = useMemo(
    () => ({
      open: openDiagram,
      newDiagram: (p) => void newDiagram(p),
      newFolder: (p) => void newFolder(p),
      rename: async (path, name) => {
        try {
          const next = await api.rename(path, name);
          docs.rename(path, next);
          setSelected(next);
          await refreshTree();
          return true;
        } catch (err) {
          fail(err);
          return false;
        }
      },
      trash: async (node) => {
        const what = node.kind === "dir" ? `the folder “${node.name}” and everything in it` : `“${displayName(node.name)}”`;
        if (!window.confirm(`Move ${what} to the Trash?`)) return;
        try {
          await api.trash(node.path);
          docs.forget(node.path);
          await refreshTree();
        } catch (err) {
          fail(err);
        }
      },
      move: async (path, dest) => {
        try {
          const next = await api.move(path, dest);
          docs.rename(path, next);
          await refreshTree();
        } catch (err) {
          fail(err);
        }
      },
      reveal: (path) => void api.reveal(path).catch(fail),
      dropFiles: (files, dest) => void importFiles(files, dest),
      collapse: () => setSidebarCollapsed(true),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [openDiagram, newDiagram, newFolder, refreshTree, fail],
  );

  /** Files dropped from Finder: .excalidraw files are copied into `dest`. */
  const importFiles = async (files: File[], dest: string) => {
    for (const file of files) {
      try {
        if (file.name.endsWith(".excalidraw")) {
          const path = await api.create_diagram(dest, file.name, await file.text());
          await docs.open(path);
        } else {
          toast(`Skipped ${file.name}: drop images onto the canvas to insert them`);
        }
      } catch (err) {
        fail(err);
      }
    }
    await refreshTree();
  };

  // ---------------------------------------------------------------- export / import
  const runExport = useCallback(
    async (opts: ExportOptions) => {
      const ex = excalidrawApi.current;
      const active = docs.activePath;
      if (!ex || !active) return toast("Open a diagram to export it");
      try {
        const result = await exportDiagram(ex, displayName(active), opts);
        if (result) {
          const note = result.method === "pdf-raster" ? " (raster fallback)" : "";
          toast(`Exported ${result.path.split("/").pop()}${note}`);
        }
      } catch (err) {
        fail(err);
      }
    },
    [toast, fail],
  );

  const openExportDialog = useCallback(
    (kind: ExportOptions["kind"] = "png") => {
      if (!excalidrawApi.current || !docs.activePath) return toast("Open a diagram to export it");
      const selectedIds = selectionOf(excalidrawApi.current);
      setExportDialog({ kind, ...exportPrefs.current, selectionOnly: selectedIds.length > 0, selectedIds });
    },
    [toast],
  );

  const importDialog = useCallback(async () => {
    const active = docs.activePath;
    const dest = selected ? selectedDirOf(selected, tree) : active ? parentDir(active) : "";
    try {
      const result = await api.import_dialog(dest);
      if (!result) return;
      await refreshTree();
      for (const path of result.diagrams) await docs.open(path);
      if (result.images.length) {
        if (!docs.activePath) {
          const path = await api.create_diagram(dest, result.images[0]!.name.replace(/\.[^.]+$/, ""), null);
          await refreshTree();
          await docs.open(path);
        }
        const ex = await waitForApi(excalidrawApi);
        await insertImages(ex, result.images);
      }
    } catch (err) {
      fail(err);
    }
  }, [selected, tree, refreshTree, fail]);

  // ---------------------------------------------------------------- templates / library / timer
  const newFromTemplate = useCallback(
    async (template: TreeNode | null) => {
      setTemplatePicker(false);
      const active = docs.activePath;
      let parent = selected ? selectedDirOf(selected, tree) : active ? parentDir(active) : "";
      if (parent === "templates" || parent.startsWith("templates/")) parent = "";
      try {
        const content = template ? (await api.read_diagram(template.path)).content : null;
        const path = await api.create_diagram(parent, template ? displayName(template.name) : "Untitled", content);
        await refreshTree();
        await docs.open(path);
        setSelected(path);
        setRenaming(path);
        setSidebarCollapsed(false);
      } catch (err) {
        fail(err);
      }
    },
    [selected, tree, refreshTree, fail],
  );

  const onLibraryChange = useCallback((items: LibraryItems) => {
    setLibrary(items);
    void api.save_library(serializeLibrary(items)).catch(() => {});
  }, []);

  const startTimer = useCallback((minutes: number) => {
    timerDone.current = false;
    setTimer({ endsAt: Date.now() + minutes * 60_000, minutes });
  }, []);
  const onTimerDone = useCallback(() => {
    if (timerDone.current) return;
    timerDone.current = true;
    toast("Time's up!");
  }, [toast]);

  // ---------------------------------------------------------------- menu actions
  const handleMenu = useCallback(
    async (action: string) => {
      const active = docs.activePath;
      const ex = excalidrawApi.current;
      switch (action) {
        case "new-diagram":
          return newDiagram(selected ? selectedDirOf(selected, tree) : active ? parentDir(active) : "");
        case "new-folder":
          return newFolder(selectedDirOf(selected, tree));
        case "save":
          if (active && (await docs.save(active))) toast("Saved");
          else if (active) fail(new Error(docs.getSnapshot().metas[active]?.error ?? "Save failed"));
          return;
        case "close-tab":
          return active && docs.close(active);
        case "next-tab":
        case "prev-tab": {
          const tabs = docs.tabList();
          if (!active || tabs.length < 2) return;
          const i = tabs.indexOf(active) + (action === "next-tab" ? 1 : -1);
          return docs.setActive(tabs[(i + tabs.length) % tabs.length]!);
        }
        case "reveal":
          return api.reveal(active ?? selected ?? "").catch(fail);
        case "settings":
          return setSettingsOpen(true);
        case "change-workspace": {
          const choice = await api.choose_workspace().catch(fail);
          if (choice) {
            await docs.saveAll();
            for (const p of docs.tabList()) docs.forget(p);
            setWorkspace(choice.workspace);
            if (choice.fresh) await seedTemplates();
            toast(`Workspace: ${choice.workspace}`);
          }
          return;
        }
        case "toggle-sidebar":
          return setSidebarCollapsed((c) => !c);
        case "find":
          setSidebarCollapsed(false);
          setTimeout(() => searchRef.current?.focus(), 0);
          return;
        case "toggle-theme":
          return applyTheme(themeRef.current === "dark" ? "light" : "dark");
        case "toggle-grid":
          if (ex) ex.updateScene({ appState: { gridModeEnabled: !ex.getAppState().gridModeEnabled } });
          return;
        case "two-sided-arrows":
          if (ex && active) toast(toggleTwoSidedArrows(ex));
          return;
        case "new-from-template":
          return setTemplatePicker(true);
        case "timer-45":
          return startTimer(45);
        case "timer-60":
          return startTimer(60);
        case "timer-stop":
          return setTimer(null);
        case "export-dialog":
          return openExportDialog();
        case "export-png":
        case "export-jpeg":
        case "export-svg":
        case "export-pdf":
        case "export-excalidraw":
          return openExportDialog(action.slice(7) as ExportOptions["kind"]);
        case "copy-png":
          if (!ex || !active) return toast("Open a diagram to copy it");
          try {
            await copyPng(ex, hasSelection(ex));
            toast(hasSelection(ex) ? "Copied selection as PNG" : "Copied as PNG");
          } catch (err) {
            fail(err);
          }
          return;
        case "import":
          return importDialog();
        case "undo":
        case "redo":
          return undoRedo(action);
        default:
          console.warn(`Unhandled menu action ${action}`);
      }
    },
    [newDiagram, newFolder, selected, tree, toast, fail, openExportDialog, importDialog, startTimer],
  );

  const handleMenuRef = useRef(handleMenu);
  handleMenuRef.current = handleMenu;

  useEffect(() => {
    const offMenu = on("menu", ({ action }) => void handleMenuRef.current(action));
    const offKeys = installShortcuts((action) => void handleMenuRef.current(action));
    const offFlush = on("flush", () => {
      void docs.saveAll().finally(() => api.flushed());
    });
    return () => {
      offMenu();
      offKeys();
      offFlush();
    };
  }, []);

  // ---------------------------------------------------------------- prefs
  useEffect(() => {
    if (!init) return;
    const t = setTimeout(() => void api.save_prefs({ sidebarCollapsed, sidebarWidth }).catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [init, sidebarCollapsed, sidebarWidth]);

  // ---------------------------------------------------------------- render
  if (bootError) return <div className="boot-error">{bootError}</div>;
  if (!init) return <div className="boot" />;
  if (!workspace)
    return (
      <Onboarding
        defaultWorkspace={init.defaultWorkspace}
        onChosen={(c) => {
          setWorkspace(c.workspace);
          if (c.fresh) void seedTemplates().then(() => api.list_tree().then(setTree));
        }}
      />
    );

  const openPaths = new Set(snap.tabs);
  const dirtyPaths = new Set(snap.tabs.filter((p) => snap.metas[p]?.dirty));
  const status = docs.status(snap.active);

  return (
    <div className={`app theme-${theme}`}>
      {!sidebarCollapsed && (
        <Sidebar
          tree={tree}
          workspace={workspace}
          activePath={snap.active}
          openPaths={openPaths}
          dirtyPaths={dirtyPaths}
          renaming={renaming}
          setRenaming={setRenaming}
          selected={selected}
          setSelected={setSelected}
          searchRef={searchRef}
          width={sidebarWidth}
          onResize={setSidebarWidth}
          actions={sidebarActions}
        />
      )}
      <main className="main">
        <header className="topbar pywebview-drag-region">
          {sidebarCollapsed && (
            <button className="icon-btn" title="Show Sidebar (⌃⌘S)" onClick={() => setSidebarCollapsed(false)}>
              <SidebarIcon />
            </button>
          )}
          <TabBar snap={snap} onActivate={(p) => docs.setActive(p)} onClose={(p) => void docs.close(p)} />
          <div className="topbar-spacer" />
          <Timer
            endsAt={timer?.endsAt ?? null}
            minutes={timer?.minutes ?? null}
            onStart={startTimer}
            onStop={() => setTimer(null)}
            onDone={onTimerDone}
          />
          <button className="btn" title="New from Template (⇧⌘N)" onClick={() => setTemplatePicker(true)}>
            <TemplateIcon /> New
          </button>
          <button className="icon-btn" title="Settings (⌘,)" onClick={() => setSettingsOpen(true)}>
            <GearIcon />
          </button>
          <Dropdown
            title="Export (⇧⌘E)"
            trigger={
              <>
                <ExportIcon /> Export
              </>
            }
            items={[
              { label: "Export…", shortcut: "⇧⌘E", onSelect: () => openExportDialog() },
              { label: "PNG…", onSelect: () => openExportDialog("png"), separatorBefore: true },
              { label: "JPEG…", onSelect: () => openExportDialog("jpeg") },
              { label: "SVG…", onSelect: () => openExportDialog("svg") },
              { label: "PDF…", onSelect: () => openExportDialog("pdf") },
              { label: ".excalidraw…", onSelect: () => openExportDialog("excalidraw") },
              { label: "Copy as PNG", shortcut: "⇧⌘C", onSelect: () => void handleMenu("copy-png"), separatorBefore: true },
              { label: "Import…", shortcut: "⌘O", onSelect: () => void importDialog(), separatorBefore: true },
            ]}
          />
          {status && (
            <span className={`save-status ${status}`} title={activeMeta?.error}>
              {status === "saved" ? "Saved" : status === "saving" ? "Saving…" : status === "error" ? "Save failed" : "Unsaved"}
            </span>
          )}
        </header>
        {snap.active && activeMeta?.conflict && (
          <div className="banner">
            <span>“{displayName(snap.active)}” changed on disk while you were editing.</span>
            <button className="btn" onClick={() => void docs.reload(snap.active!)}>
              Reload from Disk
            </button>
            <button className="btn" onClick={() => void docs.save(snap.active!)}>
              Keep Mine
            </button>
          </div>
        )}
        {snap.active && activeMeta?.missing && !activeMeta.conflict && (
          <div className="banner">
            <span>“{displayName(snap.active)}” was moved or deleted on disk.</span>
            <button className="btn" onClick={() => void docs.save(snap.active!)}>
              Save Here Again
            </button>
            <button className="btn" onClick={() => docs.forget(snap.active!)}>
              Close Tab
            </button>
          </div>
        )}
        <div className="canvas-area">
          {snap.active && activeMeta?.status === "ready" && library ? (
            <Canvas
              path={snap.active}
              revision={activeMeta.revision}
              theme={theme}
              libraryItems={library}
              onApi={(a) => (excalidrawApi.current = a)}
              onThemeChange={setTheme}
              onLibraryChange={onLibraryChange}
              onMenuAction={(a) => void handleMenu(a)}
              onDropFiles={(files) => void importFiles(files, snap.active ? parentDir(snap.active) : "")}
            />
          ) : snap.active && activeMeta?.status === "error" ? (
            <div className="empty-state error">
              <p>Could not open {snap.active}</p>
              <p className="muted">{activeMeta.error}</p>
            </div>
          ) : snap.active ? (
            <div className="empty-state" />
          ) : (
            <div className="empty-state">
              <p>No diagram open</p>
              <p className="muted">Pick one in the sidebar, or press ⌘N for a new diagram.</p>
            </div>
          )}
        </div>
      </main>
      {settingsOpen && init && (
        <Settings
          workspace={workspace}
          version={init.version}
          theme={theme}
          onTheme={applyTheme}
          onChangeWorkspace={() => {
            setSettingsOpen(false);
            void handleMenu("change-workspace");
          }}
          onReveal={() => void api.reveal("").catch(fail)}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {templatePicker && (
        <TemplatePicker onPick={(t) => void newFromTemplate(t)} onCancel={() => setTemplatePicker(false)} />
      )}
      {exportDialog && (
        <ExportDialog
          initial={exportDialog}
          canSelect={(exportDialog.selectedIds?.length ?? 0) > 0}
          onCancel={() => setExportDialog(null)}
          onExport={(opts) => {
            setExportDialog(null);
            exportPrefs.current = { scale: opts.scale, background: opts.background };
            void api.save_prefs({ exportScale: opts.scale, exportBackground: opts.background }).catch(() => {});
            void runExport(opts);
          }}
        />
      )}
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Built-in library on first run; afterwards the saved library (user edits kept). */
async function loadLibrary(): Promise<LibraryItems> {
  const saved = await api.load_library().catch(() => null);
  return (saved && parseLibrary(saved)) || defaultLibrary();
}

/** New workspaces get the Greenfield System template in templates/. */
async function seedTemplates() {
  try {
    const existing = await api.list_templates();
    if (!existing.some((t) => displayName(t.name) === STARTER_TEMPLATE_NAME)) {
      await api.create_diagram("templates", STARTER_TEMPLATE_NAME, greenfieldTemplate());
    }
  } catch (err) {
    console.warn("Could not create the default template", err);
  }
}

async function waitForApi(ref: { current: ExcalidrawImperativeAPI | null }): Promise<ExcalidrawImperativeAPI> {
  // The canvas remounts per tab; wait for the instance showing the active diagram.
  const ready = () => ref.current && ref.current.getAppState().name === docs.activePath;
  for (let i = 0; i < 100 && !ready(); i++) await new Promise((r) => setTimeout(r, 50));
  if (!ref.current || !ready()) throw new Error("Canvas is not ready");
  await new Promise((r) => setTimeout(r, 100));
  return ref.current;
}

async function restoreSession(state: InitState) {
  const tabs = [...state.openTabs];
  for (const p of state.pendingOpen) if (!tabs.includes(p)) tabs.push(p);
  const active = state.pendingOpen.at(-1) ?? state.activeTab;
  await Promise.all(tabs.map((p) => docs.open(p, false)));
  // Tabs whose files are gone are dropped quietly.
  for (const p of tabs) if (docs.getSnapshot().metas[p]?.status === "error") docs.forget(p);
  docs.setActive(active && docs.isOpen(active) ? active : (docs.tabList()[0] ?? null));
}

function allFiles(nodes: TreeNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.kind === "file") out.push(n.path);
    else allFiles(n.children ?? [], out);
  }
  return out;
}

function selectedDirOf(selected: string | null, tree: TreeNode[]): string {
  if (!selected) return "";
  const find = (nodes: TreeNode[]): TreeNode | undefined => {
    for (const n of nodes) {
      if (n.path === selected) return n;
      const hit = n.children && find(n.children);
      if (hit) return hit;
    }
  };
  const node = find(tree);
  if (!node) return "";
  return node.kind === "dir" ? node.path : parentDir(node.path);
}

/** Edit ▸ Undo/Redo: native text undo inside inputs, Excalidraw history on the canvas. */
function undoRedo(action: "undo" | "redo") {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    document.execCommand(action);
    return;
  }
  document.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "z",
      code: "KeyZ",
      metaKey: true,
      shiftKey: action === "redo",
      bubbles: true,
      cancelable: true,
    }),
  );
}
