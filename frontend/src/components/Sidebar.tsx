import { useEffect, useMemo, useRef, useState } from "react";
import type { TreeNode } from "../bridge";
import { displayName, parentDir } from "../scene";
import { ChevronIcon, FileIcon, FolderIcon, NewFileIcon, NewFolderIcon, SidebarIcon } from "./icons";

export interface SidebarActions {
  open: (path: string) => void;
  newDiagram: (parent: string) => void;
  newFolder: (parent: string) => void;
  rename: (path: string, newName: string) => Promise<boolean>;
  trash: (node: TreeNode) => void;
  move: (path: string, destDir: string) => void;
  reveal: (path: string) => void;
  dropFiles: (files: File[], destDir: string) => void;
  collapse: () => void;
}

interface Props {
  tree: TreeNode[];
  workspace: string;
  activePath: string | null;
  openPaths: Set<string>;
  dirtyPaths: Set<string>;
  renaming: string | null;
  setRenaming: (path: string | null) => void;
  selected: string | null;
  setSelected: (path: string | null) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  width: number;
  onResize: (width: number) => void;
  actions: SidebarActions;
}

interface Menu {
  x: number;
  y: number;
  node: TreeNode | null; // null = workspace root
}

const DRAG_TYPE = "application/x-sketchboard-path";

function filterTree(nodes: TreeNode[], query: string): TreeNode[] {
  const q = query.toLowerCase();
  const out: TreeNode[] = [];
  for (const node of nodes) {
    if (node.kind === "dir") {
      const children = filterTree(node.children ?? [], query);
      if (children.length || node.name.toLowerCase().includes(q)) out.push({ ...node, children });
    } else if (displayName(node.name).toLowerCase().includes(q)) {
      out.push(node);
    }
  }
  return out;
}

export function Sidebar(props: Props) {
  const { tree, actions } = props;
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => loadExpanded());
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  useEffect(() => saveExpanded(expanded), [expanded]);

  // Reveal the active file: expand its ancestors.
  useEffect(() => {
    if (!props.activePath) return;
    const parts = props.activePath.split("/").slice(0, -1);
    setExpanded((prev) => {
      const next = new Set(prev);
      let changed = false;
      parts.forEach((_, i) => {
        const p = parts.slice(0, i + 1).join("/");
        if (!next.has(p)) {
          next.add(p);
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [props.activePath]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener("pointerdown", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("blur", close);
    };
  }, [menu]);

  const visible = useMemo(() => (query ? filterTree(tree, query) : tree), [tree, query]);

  const toggle = (path: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  const onDragOver = (e: React.DragEvent, dir: string) => {
    const internal = e.dataTransfer.types.includes(DRAG_TYPE);
    const external = e.dataTransfer.types.includes("Files");
    if (!internal && !external) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = internal ? "move" : "copy";
    setDropTarget(dir);
  };

  const onDrop = (e: React.DragEvent, dir: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(null);
    const src = e.dataTransfer.getData(DRAG_TYPE);
    if (src) {
      if (parentDir(src) !== dir && src !== dir) actions.move(src, dir);
    } else if (e.dataTransfer.files.length) {
      actions.dropFiles([...e.dataTransfer.files], dir);
    }
  };

  const contextFor = (e: React.MouseEvent, node: TreeNode | null) => {
    e.preventDefault();
    e.stopPropagation();
    props.setSelected(node?.path ?? null);
    setMenu({ x: e.clientX, y: e.clientY, node });
  };

  const renderNode = (node: TreeNode, depth: number): React.ReactNode => {
    const isDir = node.kind === "dir";
    const isOpen = isDir && (expanded.has(node.path) || !!query);
    const dir = isDir ? node.path : parentDir(node.path);
    const classes = [
      "tree-row",
      node.path === props.activePath && "active",
      node.path === props.selected && "selected",
      isDir && dropTarget === node.path && "drop-target",
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <li key={node.path}>
        <div
          className={classes}
          style={{ paddingLeft: 8 + depth * 14 }}
          draggable={props.renaming !== node.path}
          title={node.path}
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAG_TYPE, node.path);
            e.dataTransfer.effectAllowed = "move";
          }}
          onDragOver={(e) => onDragOver(e, dir)}
          onDragLeave={() => setDropTarget(null)}
          onDrop={(e) => onDrop(e, dir)}
          onClick={() => {
            props.setSelected(node.path);
            if (isDir) toggle(node.path);
            else actions.open(node.path);
          }}
          onContextMenu={(e) => contextFor(e, node)}
        >
          <span className="tree-chevron">{isDir && <ChevronIcon open={isOpen} />}</span>
          <span className="tree-icon">{isDir ? <FolderIcon open={isOpen} /> : <FileIcon />}</span>
          {props.renaming === node.path ? (
            <RenameInput
              initial={isDir ? node.name : displayName(node.name)}
              onDone={async (name) => {
                if (name === null) props.setRenaming(null);
                else if (await actions.rename(node.path, name)) props.setRenaming(null);
              }}
            />
          ) : (
            <span className="tree-name">
              {isDir ? node.name : displayName(node.name)}
              {props.dirtyPaths.has(node.path) && <span className="dirty-dot" title="Unsaved changes" />}
            </span>
          )}
        </div>
        {isOpen && node.children && node.children.length > 0 && (
          <ul>{node.children.map((c) => renderNode(c, depth + 1))}</ul>
        )}
      </li>
    );
  };

  const selectedDir = (() => {
    const sel = props.selected;
    if (!sel) return "";
    const find = (nodes: TreeNode[]): TreeNode | undefined => {
      for (const n of nodes) {
        if (n.path === sel) return n;
        const hit = n.children && find(n.children);
        if (hit) return hit;
      }
    };
    const node = find(tree);
    return node ? (node.kind === "dir" ? node.path : parentDir(node.path)) : "";
  })();

  const wsName = props.workspace.split("/").pop() || props.workspace;

  return (
    <aside className="sidebar" style={{ width: props.width }}>
      <div className="sidebar-header pywebview-drag-region">
        <span className="sidebar-title" title={props.workspace}>
          {wsName}
        </span>
        <button className="icon-btn" title="New Diagram (⌘N)" onClick={() => actions.newDiagram(selectedDir)}>
          <NewFileIcon />
        </button>
        <button className="icon-btn" title="New Folder (⌥⌘N)" onClick={() => actions.newFolder(selectedDir)}>
          <NewFolderIcon />
        </button>
        <button className="icon-btn" title="Hide Sidebar (⌃⌘S)" onClick={actions.collapse}>
          <SidebarIcon />
        </button>
      </div>
      <div className="sidebar-search">
        <input
          ref={props.searchRef}
          type="search"
          placeholder="Filter diagrams"
          value={query}
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setQuery("");
              e.currentTarget.blur();
            } else if (e.key === "Enter") {
              const first = firstFile(visible);
              if (first) actions.open(first);
            }
          }}
        />
      </div>
      <div
        className={`tree ${dropTarget === "" ? "drop-target" : ""}`}
        onContextMenu={(e) => contextFor(e, null)}
        onDragOver={(e) => onDragOver(e, "")}
        onDragLeave={() => setDropTarget(null)}
        onDrop={(e) => onDrop(e, "")}
        onClick={(e) => {
          if (e.target === e.currentTarget) props.setSelected(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && props.selected && !props.renaming) props.setRenaming(props.selected);
        }}
        tabIndex={0}
      >
        {visible.length === 0 ? (
          <div className="tree-empty">{query ? "No matching diagrams" : "Empty workspace"}</div>
        ) : (
          <ul>{visible.map((n) => renderNode(n, 0))}</ul>
        )}
      </div>
      <div
        className="sidebar-resizer"
        onPointerDown={(e) => {
          const startX = e.clientX;
          const startW = props.width;
          const move = (ev: PointerEvent) =>
            props.onResize(Math.max(180, Math.min(520, startW + ev.clientX - startX)));
          const up = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
          };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", up);
        }}
      />
      {menu && (
        <ContextMenu
          menu={menu}
          onClose={() => setMenu(null)}
          actions={actions}
          setRenaming={props.setRenaming}
        />
      )}
    </aside>
  );
}

function firstFile(nodes: TreeNode[]): string | null {
  for (const n of nodes) {
    if (n.kind === "file") return n.path;
    const hit = firstFile(n.children ?? []);
    if (hit) return hit;
  }
  return null;
}

function ContextMenu(props: {
  menu: Menu;
  onClose: () => void;
  actions: SidebarActions;
  setRenaming: (p: string | null) => void;
}) {
  const { node, x, y } = props.menu;
  const dir = node ? (node.kind === "dir" ? node.path : parentDir(node.path)) : "";
  const item = (label: string, fn: () => void, danger = false) => (
    <button
      className={`menu-item ${danger ? "danger" : ""}`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => {
        props.onClose();
        fn();
      }}
    >
      {label}
    </button>
  );
  const style = { left: Math.min(x, window.innerWidth - 200), top: Math.min(y, window.innerHeight - 220) };
  return (
    <div className="context-menu" style={style} onPointerDown={(e) => e.stopPropagation()}>
      {node?.kind === "file" && item("Open", () => props.actions.open(node.path))}
      {item("New Diagram", () => props.actions.newDiagram(dir))}
      {item("New Folder", () => props.actions.newFolder(dir))}
      {node && <div className="menu-sep" />}
      {node && item("Rename", () => props.setRenaming(node.path))}
      {item("Reveal in Finder", () => props.actions.reveal(node?.path ?? ""))}
      {node && <div className="menu-sep" />}
      {node && item("Move to Trash", () => props.actions.trash(node), true)}
    </div>
  );
}

function RenameInput(props: { initial: string; onDone: (name: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    props.onDone(value === null || value.trim() === "" || value === props.initial ? null : value.trim());
    setTimeout(() => (done.current = false), 0);
  };
  return (
    <input
      ref={ref}
      className="rename-input"
      defaultValue={props.initial}
      spellCheck={false}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(e.currentTarget.value);
        if (e.key === "Escape") finish(null);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}

const EXPANDED_KEY = "sketchboard.expanded";

function loadExpanded(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function saveExpanded(set: Set<string>) {
  try {
    localStorage.setItem(EXPANDED_KEY, JSON.stringify([...set]));
  } catch {
    /* private mode */
  }
}
