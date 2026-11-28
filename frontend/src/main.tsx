// Excalidraw loads fonts from here: the copy bundled next to index.html (no CDN).
window.EXCALIDRAW_ASSET_PATH = new URL("./", window.location.href).href;
window.EXCALIDRAW_EXPORT_SOURCE = "https://excalidraw.com";

import "@excalidraw/excalidraw/index.css";
import "./styles.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
