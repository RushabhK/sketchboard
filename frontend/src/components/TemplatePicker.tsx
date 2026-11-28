import { useEffect, useState } from "react";
import { api, type TreeNode } from "../bridge";
import { displayName } from "../scene";

interface Props {
  onPick: (template: TreeNode | null) => void; // null = blank board
  onCancel: () => void;
}

export function TemplatePicker({ onPick, onCancel }: Props) {
  const [templates, setTemplates] = useState<TreeNode[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.list_templates().then(setTemplates, (e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  return (
    <div className="modal-backdrop" onMouseDown={onCancel}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="New from Template">
        <h2>New from Template</h2>
        <div className="list">
          <button className="list-item" onClick={() => onPick(null)}>
            <strong>Blank board</strong>
            <small>An empty canvas</small>
          </button>
          {templates?.map((t) => (
            <button key={t.path} className="list-item" onClick={() => onPick(t)}>
              <strong>{displayName(t.name)}</strong>
              <small>{t.path}</small>
            </button>
          ))}
        </div>
        {templates?.length === 0 && (
          <p className="muted hint">Save any diagram into the templates/ folder to use it as a template.</p>
        )}
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
