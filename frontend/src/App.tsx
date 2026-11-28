import { Excalidraw } from "@excalidraw/excalidraw";
import { useEffect, useState } from "react";
import { api } from "./bridge";

export default function App() {
  const [status, setStatus] = useState("connecting…");
  useEffect(() => {
    api.init().then(
      (s) => {
        setStatus(`bridge ok · v${s.version} · workspace ${s.workspace ?? "(none)"}`);
        void api.log("info", `M1 bridge ok, fonts=${document.fonts.size}`);
      },
      (e: Error) => setStatus(e.message),
    );
  }, []);
  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <div style={{ padding: 6, fontFamily: "system-ui", fontSize: 12 }}>{status}</div>
      <div style={{ flex: 1 }}>
        <Excalidraw />
      </div>
    </div>
  );
}
