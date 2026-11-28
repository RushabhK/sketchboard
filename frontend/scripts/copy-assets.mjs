// Copies Excalidraw's fonts into public/ so they are bundled with the app
// and served locally (no CDN at runtime).
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = resolve(root, "node_modules/@excalidraw/excalidraw/dist/prod/fonts");
const dest = resolve(root, "public/fonts");

if (!existsSync(src)) {
  console.error(`Excalidraw fonts not found at ${src}; run npm install`);
  process.exit(1);
}
rmSync(dest, { recursive: true, force: true });
cpSync(src, dest, { recursive: true });
console.log(`Copied Excalidraw fonts -> ${dest}`);
