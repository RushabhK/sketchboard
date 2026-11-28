import { useState } from "react";
import { api, type WorkspaceChoice } from "../bridge";

export function Onboarding(props: { defaultWorkspace: string; onChosen: (c: WorkspaceChoice) => void }) {
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<WorkspaceChoice | null>) => {
    try {
      const choice = await fn();
      if (choice) props.onChosen(choice);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="onboarding">
      <div className="onboarding-card">
        <h1>Welcome to Sketchboard</h1>
        <p>
          Pick a folder for your diagrams. Every diagram is a plain <code>.excalidraw</code> file in
          this folder, so you can use Finder, git and excalidraw.com with them.
        </p>
        <div className="onboarding-actions">
          <button className="btn primary" onClick={() => run(api.use_default_workspace)}>
            Use {props.defaultWorkspace.replace(/^\/Users\/[^/]+/, "~")}
          </button>
          <button className="btn" onClick={() => run(api.choose_workspace)}>
            Choose Folder…
          </button>
        </div>
        <p className="muted">
          New workspaces get <code>practice/</code>, <code>architecture/</code> and{" "}
          <code>templates/</code> folders. You can change the folder later in Settings (⌘,).
        </p>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}
