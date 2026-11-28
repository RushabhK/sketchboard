import type { ExcalidrawImperativeAPI, LibraryItems } from "@excalidraw/excalidraw/types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, on, type InitState, type TreeNode } from "./bridge";
import { Canvas, type Theme } from "./components/Canvas";
import { Onboarding } from "./components/Onboarding";
import { Sidebar, type SidebarActions } from "./components/Sidebar";
import { SidebarIcon } from "./components/icons";
import { docs, useDocs } from "./docs";
import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import { displayName, parentDir } from "./scene";

// StrictMode mounts effects twice in dev; the Python init must run once.
let initPromise: Promise<InitState> | null = null;
const initOnce = () => (initPromise ??= api.init());

const systemTheme = (): Theme => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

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
  const [theme, setTheme] = useState<Theme>(systemTheme);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(260);
  const [selected, setSelected] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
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

  // ---------------------------------------------------------------- boot
  useEffect(() => {
    initOnce().then(
      (state) => {
        setInit(state);
        setSidebarCollapsed(state.sidebarCollapsed);
        setSidebarWidth(state.sidebarWidth);
        if (state.workspace) setWorkspace(state.workspace);
      },
      (err: Error) => setBootError(err.message),
    );
  }, []);

  useEffect(() => {
    if (workspace) void refreshTree();
  }, [workspace, refreshTree]);

  // Follow the system appearance.
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const next = systemTheme();
      setTheme(next);
      excalidrawApi.current?.updateScene({ appState: { theme: next } });
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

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
        case "reveal":
          return api.reveal(active ?? selected ?? "").catch(fail);
        case "change-workspace":
        case "settings": {
          const choice = await api.choose_workspace().catch(fail);
          if (choice) {
            await docs.saveAll();
            for (const p of docs.tabList()) docs.forget(p);
            setWorkspace(choice.workspace);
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
          if (ex) {
            const next = ex.getAppState().theme === "dark" ? "light" : "dark";
            ex.updateScene({ appState: { theme: next } });
            setTheme(next);
          }
          return;
        case "toggle-grid":
          if (ex) ex.updateScene({ appState: { gridModeEnabled: !ex.getAppState().gridModeEnabled } });
          return;
        case "undo":
        case "redo":
          return undoRedo(action);
        default:
          console.warn(`Unhandled menu action ${action}`);
      }
    },
    [newDiagram, newFolder, selected, tree, toast, fail],
  );

  const handleMenuRef = useRef(handleMenu);
  handleMenuRef.current = handleMenu;

  useEffect(() => {
    const offMenu = on("menu", ({ action }) => void handleMenuRef.current(action));
    const offFlush = on("flush", () => {
      void docs.saveAll().finally(() => api.flushed());
    });
    return () => {
      offMenu();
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
          <div className="topbar-title">{snap.active ? displayName(snap.active) : ""}</div>
          <div className="topbar-spacer" />
          {status && (
            <span className={`save-status ${status}`} title={activeMeta?.error}>
              {status === "saved" ? "Saved" : status === "saving" ? "Saving…" : status === "error" ? "Save failed" : "Unsaved"}
            </span>
          )}
        </header>
        <div className="canvas-area">
          {snap.active && activeMeta?.status === "ready" ? (
            <Canvas
              path={snap.active}
              revision={activeMeta.revision}
              theme={theme}
              libraryItems={null as LibraryItems | null}
              onApi={(a) => (excalidrawApi.current = a)}
              onThemeChange={setTheme}
              onLibraryChange={() => {}}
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
