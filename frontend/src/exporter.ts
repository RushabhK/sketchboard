// Renders exports with Excalidraw's own exporters; Python writes the files.

import { exportToBlob, exportToSvg, serializeAsJSON } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { api, type ExportKind, type ExportResult } from "./bridge";

export interface ExportOptions {
  kind: ExportKind;
  scale: 1 | 2 | 3;
  background: boolean;
  selectionOnly: boolean;
  /** Selection captured when the export was started (focus changes may clear it). */
  selectedIds?: string[];
}

const PADDING = 16;

/** Selected elements plus what visually belongs to them (bound text, frame children). */
function exportElements(
  ex: ExcalidrawImperativeAPI,
  selectionOnly: boolean,
  selectedIds?: string[],
): readonly ExcalidrawElement[] {
  const all = ex.getSceneElements();
  if (!selectionOnly) return all;
  const ids = new Set(selectedIds ?? selectionOf(ex));
  return all.filter(
    (el) =>
      ids.has(el.id) ||
      ("containerId" in el && el.containerId != null && ids.has(el.containerId)) ||
      (el.frameId != null && ids.has(el.frameId)),
  );
}

export function selectionOf(ex: ExcalidrawImperativeAPI | null): string[] {
  if (!ex) return [];
  const selected = ex.getAppState().selectedElementIds;
  return Object.keys(selected).filter((id) => selected[id]);
}

export function hasSelection(ex: ExcalidrawImperativeAPI | null): boolean {
  return selectionOf(ex).length > 0;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function renderPng(
  ex: ExcalidrawImperativeAPI,
  opts: { scale: number; background: boolean; selectionOnly: boolean; selectedIds?: string[]; forceWhite?: boolean },
): Promise<string> {
  const elements = exportElements(ex, opts.selectionOnly, opts.selectedIds);
  if (!elements.length) throw new Error("Nothing to export");
  const appState = ex.getAppState();
  const blob = await exportToBlob({
    elements,
    files: ex.getFiles(),
    mimeType: "image/png",
    exportPadding: PADDING,
    appState: {
      ...appState,
      exportBackground: opts.forceWhite ? true : opts.background,
      viewBackgroundColor: opts.forceWhite ? "#ffffff" : appState.viewBackgroundColor,
      exportWithDarkMode: false,
      exportEmbedScene: false,
    },
    getDimensions: (width: number, height: number) => ({
      width: width * opts.scale,
      height: height * opts.scale,
      scale: opts.scale,
    }),
  });
  return blobToBase64(blob);
}

export async function renderSvg(
  ex: ExcalidrawImperativeAPI,
  opts: { background: boolean; selectionOnly: boolean; selectedIds?: string[] },
): Promise<string> {
  const elements = exportElements(ex, opts.selectionOnly, opts.selectedIds);
  if (!elements.length) throw new Error("Nothing to export");
  const svg = await exportToSvg({
    elements,
    files: ex.getFiles(),
    exportPadding: PADDING,
    appState: {
      ...ex.getAppState(),
      exportBackground: opts.background,
      exportWithDarkMode: false,
      exportEmbedScene: false,
    },
  });
  return new XMLSerializer().serializeToString(svg);
}

/** Runs the export, then Python shows the Save dialog and writes the file. null = cancelled. */
export async function exportDiagram(
  ex: ExcalidrawImperativeAPI,
  name: string,
  opts: ExportOptions,
): Promise<ExportResult | null> {
  const base = opts.selectionOnly ? `${name} (selection)` : name;
  switch (opts.kind) {
    case "png":
      return api.export("png", `${base}.png`, { png: await renderPng(ex, opts) });
    case "jpeg":
      return api.export("jpeg", `${base}.jpg`, { png: await renderPng(ex, { ...opts, forceWhite: true }) });
    case "svg":
      return api.export("svg", `${base}.svg`, { text: await renderSvg(ex, opts) });
    case "pdf": {
      // Vector from the SVG; the PNG is the high-resolution raster fallback.
      const [text, png] = await Promise.all([
        renderSvg(ex, opts),
        renderPng(ex, { ...opts, scale: 3 }),
      ]);
      return api.export("pdf", `${base}.pdf`, { text, png, rasterScale: 3 });
    }
    case "excalidraw": {
      const elements = exportElements(ex, opts.selectionOnly, opts.selectedIds);
      const text = serializeAsJSON(elements, ex.getAppState(), ex.getFiles(), "local");
      return api.export("excalidraw", `${base}.excalidraw`, { text });
    }
  }
}

export async function copyPng(ex: ExcalidrawImperativeAPI, selectionOnly: boolean): Promise<void> {
  await api.copy_png(await renderPng(ex, { scale: 2, background: true, selectionOnly }));
}
