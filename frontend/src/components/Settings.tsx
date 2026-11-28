import { useEffect } from "react";
import type { Theme } from "./Canvas";

interface Props {
  workspace: string;
  version: string;
  theme: Theme;
  onTheme: (t: Theme) => void;
  onChangeWorkspace: () => void;
  onReveal: () => void;
  onClose: () => void;
}

export function Settings(props: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        props.onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [props]);

  return (
    <div className="modal-backdrop" onMouseDown={props.onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Settings">
        <h2>Settings</h2>
        <div className="field column">
          <span>Workspace folder</span>
          <code className="path">{props.workspace}</code>
          <div className="row">
            <button className="btn" onClick={props.onChangeWorkspace}>
              Change…
            </button>
            <button className="btn" onClick={props.onReveal}>
              Reveal in Finder
            </button>
          </div>
        </div>
        <div className="field">
          <span>Appearance</span>
          <div className="seg small">
            {(["light", "dark"] as const).map((t) => (
              <button key={t} className={props.theme === t ? "on" : ""} onClick={() => props.onTheme(t)}>
                {t === "light" ? "Light" : "Dark"}
              </button>
            ))}
          </div>
        </div>
        <p className="muted hint">
          Config and your component library live in <code>~/Library/Application Support/Sketchboard/</code>.
          Sketchboard {props.version} · no network access, no telemetry.
        </p>
        <div className="modal-actions">
          <button className="btn primary" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
