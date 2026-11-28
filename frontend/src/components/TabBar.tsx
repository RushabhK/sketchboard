import type { Snapshot } from "../docs";
import { displayName } from "../scene";
import { CloseIcon } from "./icons";

interface Props {
  snap: Snapshot;
  onActivate: (path: string) => void;
  onClose: (path: string) => void;
}

export function TabBar({ snap, onActivate, onClose }: Props) {
  return (
    <div className="tabs" role="tablist">
      {snap.tabs.map((path) => {
        const meta = snap.metas[path];
        const active = path === snap.active;
        return (
          <div
            key={path}
            role="tab"
            aria-selected={active}
            className={`tab ${active ? "active" : ""} ${meta?.missing ? "missing" : ""}`}
            title={path}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                onClose(path);
              } else if (e.button === 0) onActivate(path);
            }}
          >
            <span className="tab-name">{displayName(path)}</span>
            <button
              className={`tab-close ${meta?.dirty ? "dirty" : ""}`}
              title="Close Tab (⌘W)"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => onClose(path)}
            >
              <span className="tab-dot" />
              <CloseIcon />
            </button>
          </div>
        );
      })}
    </div>
  );
}
