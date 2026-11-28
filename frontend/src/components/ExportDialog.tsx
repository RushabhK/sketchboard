import { useEffect, useState } from "react";
import type { ExportKind } from "../bridge";
import type { ExportOptions } from "../exporter";

const KINDS: { kind: ExportKind; label: string; hint: string }[] = [
  { kind: "png", label: "PNG", hint: "Image with optional transparency" },
  { kind: "jpeg", label: "JPEG", hint: "Image, always on white" },
  { kind: "svg", label: "SVG", hint: "Scalable vector image" },
  { kind: "pdf", label: "PDF", hint: "Vector PDF fitted to the diagram" },
  { kind: "excalidraw", label: ".excalidraw", hint: "Re-editable copy" },
];

interface Props {
  initial: ExportOptions;
  canSelect: boolean;
  onExport: (opts: ExportOptions) => void;
  onCancel: () => void;
}

export function ExportDialog({ initial, canSelect, onExport, onCancel }: Props) {
  const [opts, setOpts] = useState<ExportOptions>({ ...initial, selectionOnly: canSelect && initial.selectionOnly });
  const set = (p: Partial<ExportOptions>) => setOpts((o) => ({ ...o, ...p }));
  const raster = opts.kind === "png" || opts.kind === "jpeg";
  const bgLocked = opts.kind === "jpeg";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
      if (e.key === "Enter") onExport(opts);
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [opts, onExport, onCancel]);

  return (
    <div className="modal-backdrop" onMouseDown={onCancel}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Export">
        <h2>Export</h2>
        <div className="seg">
          {KINDS.map((k) => (
            <button key={k.kind} className={opts.kind === k.kind ? "on" : ""} onClick={() => set({ kind: k.kind })}>
              {k.label}
            </button>
          ))}
        </div>
        <p className="muted hint">{KINDS.find((k) => k.kind === opts.kind)?.hint}</p>

        <div className="field">
          <span>Scale</span>
          <div className="seg small">
            {([1, 2, 3] as const).map((s) => (
              <button key={s} disabled={!raster} className={opts.scale === s && raster ? "on" : ""} onClick={() => set({ scale: s })}>
                {s}×
              </button>
            ))}
          </div>
        </div>
        <label className="field">
          <span>Background</span>
          <input
            type="checkbox"
            disabled={bgLocked || opts.kind === "excalidraw"}
            checked={bgLocked || opts.background}
            onChange={(e) => set({ background: e.target.checked })}
          />
        </label>
        <label className="field">
          <span>Selection only</span>
          <input
            type="checkbox"
            disabled={!canSelect}
            checked={opts.selectionOnly}
            onChange={(e) => set({ selectionOnly: e.target.checked })}
          />
        </label>

        <div className="modal-actions">
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => onExport(opts)}>
            Export…
          </button>
        </div>
      </div>
    </div>
  );
}
