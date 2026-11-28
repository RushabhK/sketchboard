import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// WKWebView loads the production build from file://, where `crossorigin`
// on module scripts makes WebKit treat them as CORS requests and refuse them.
function stripCrossorigin(): Plugin {
  return {
    name: "strip-crossorigin",
    enforce: "post",
    transformIndexHtml: (html) => html.replace(/ crossorigin(="[^"]*")?/g, ""),
  };
}

// Content-Security-Policy: everything is local, no network at runtime.
// 'unsafe-eval' is required by pywebview, which returns bridge results via eval().
function csp(dev: boolean): Plugin {
  const self = dev ? "'self' http://localhost:5173" : "'self' file:";
  const policy = [
    `default-src ${self}`,
    `script-src ${self} 'unsafe-eval' 'wasm-unsafe-eval'${dev ? " 'unsafe-inline'" : ""}`,
    `style-src ${self} 'unsafe-inline'`,
    `font-src ${self} data: blob:`,
    `img-src ${self} data: blob:`,
    `connect-src ${self} data: blob:${dev ? " ws://localhost:5173" : ""}`,
    `worker-src ${self} blob:`,
  ].join("; ");
  return {
    name: "csp",
    transformIndexHtml: (html) =>
      html.replace(
        "<!--CSP-->",
        `<meta http-equiv="Content-Security-Policy" content="${policy}" />`,
      ),
  };
}

export default defineConfig(({ command }) => ({
  base: "./",
  plugins: [react(), csp(command === "serve"), stripCrossorigin()],
  define: { "process.env.IS_PREACT": JSON.stringify("false") },
  server: { port: 5173, strictPort: true },
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 8000 },
}));
