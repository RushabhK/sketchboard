// Built-in system-design library: simple labeled shapes (no vendor icons), built with
// Excalidraw's element skeleton API so the elements are complete and valid.

import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { LibraryItem, LibraryItems } from "@excalidraw/excalidraw/types";

type Skeleton = Parameters<typeof convertToExcalidrawElements>[0] extends readonly (infer T)[] | null ? T : never;

const STROKE = "#1e1e1e";
const label = (text: string) => ({ text, fontSize: 18 });
const base = { strokeColor: STROKE, fillStyle: "solid" as const, roughness: 1, strokeWidth: 2 };

function box(text: string, bg: string, w = 180, h = 80, extra: Partial<Skeleton> = {}): Skeleton[] {
  return [{ type: "rectangle", x: 0, y: 0, width: w, height: h, backgroundColor: bg, roundness: { type: 3 }, label: label(text), ...base, ...extra } as Skeleton];
}

function cylinder(text: string, bg: string, w = 160, h = 110): Skeleton[] {
  const cap = 28;
  const common = { ...base, backgroundColor: bg };
  return [
    { type: "ellipse", x: 0, y: h - cap, width: w, height: cap, ...common },
    { type: "rectangle", x: 0, y: cap / 2, width: w, height: h - cap, ...common, strokeColor: "transparent" },
    { type: "line", x: 0, y: cap / 2, points: [[0, 0], [0, h - cap]], ...base },
    { type: "line", x: w, y: cap / 2, points: [[0, 0], [0, h - cap]], ...base },
    { type: "ellipse", x: 0, y: 0, width: w, height: cap, ...common },
    { type: "text", x: w / 2 - text.length * 5, y: h / 2 - 2, text, fontSize: 18, ...base },
  ] as Skeleton[];
}

function queue(text: string, bg: string): Skeleton[] {
  const w = 200;
  const h = 70;
  return [
    { type: "rectangle", x: 0, y: 0, width: w, height: h, backgroundColor: bg, ...base },
    ...[0, 1, 2].map((i) => ({ type: "line", x: w - 22 - i * 18, y: 0, points: [[0, 0], [0, h]], ...base }) as Skeleton),
    { type: "text", x: 18, y: h / 2 - 12, text, fontSize: 18, ...base },
  ] as Skeleton[];
}

function stacked(text: string, bg: string): Skeleton[] {
  return [
    { type: "rectangle", x: 12, y: -12, width: 170, height: 76, backgroundColor: bg, roundness: { type: 3 }, ...base },
    { type: "rectangle", x: 0, y: 0, width: 170, height: 76, backgroundColor: bg, roundness: { type: 3 }, label: label(text), ...base },
  ] as Skeleton[];
}

const COMPONENTS: { name: string; build: () => Skeleton[] }[] = [
  { name: "Client", build: () => box("Client", "#e7f5ff", 160, 80) },
  {
    name: "Load Balancer",
    build: () => [{ type: "diamond", x: 0, y: 0, width: 200, height: 110, backgroundColor: "#fff3bf", label: label("Load\nBalancer"), ...base } as Skeleton],
  },
  { name: "API Gateway", build: () => box("API Gateway", "#e5dbff", 200, 80) },
  { name: "Service", build: () => box("Service", "#d3f9d8") },
  { name: "Database", build: () => cylinder("Database", "#d0ebff") },
  { name: "Cache", build: () => box("Cache", "#ffe3e3", 160, 70, { strokeStyle: "dashed" }) },
  { name: "Queue", build: () => queue("Queue", "#fff4e6") },
  {
    name: "CDN",
    build: () => [{ type: "ellipse", x: 0, y: 0, width: 170, height: 90, backgroundColor: "#c5f6fa", label: label("CDN"), ...base } as Skeleton],
  },
  { name: "Object Storage", build: () => cylinder("Object Storage", "#f1f3f5", 190, 110) },
  {
    name: "DNS",
    build: () => [{ type: "ellipse", x: 0, y: 0, width: 130, height: 70, backgroundColor: "#f3f0ff", label: label("DNS"), ...base } as Skeleton],
  },
  { name: "Worker", build: () => stacked("Worker", "#ebfbee") },
  {
    name: "Two-way Arrow",
    build: () => [{ type: "arrow", x: 0, y: 0, width: 200, height: 0, startArrowhead: "arrow", endArrowhead: "arrow", ...base } as Skeleton],
  },
];

function group(elements: ExcalidrawElement[]): ExcalidrawElement[] {
  // Multi-shape components move as one unit.
  if (elements.filter((e) => !("containerId" in e && e.containerId)).length < 2) return elements;
  const gid = crypto.randomUUID();
  return elements.map((e) => ({ ...e, groupIds: [...e.groupIds, gid] }));
}

export function defaultLibrary(): LibraryItems {
  const now = Date.now();
  return COMPONENTS.map(
    (c, i): LibraryItem => ({
      id: `sketchboard-${c.name.toLowerCase().replace(/\s+/g, "-")}`,
      status: "published",
      name: c.name,
      created: now - i, // keeps the declared order (newest first)
      elements: group(convertToExcalidrawElements(c.build()) as ExcalidrawElement[]) as LibraryItem["elements"],
    }),
  );
}

export function serializeLibrary(items: LibraryItems): string {
  return JSON.stringify({ type: "excalidrawlib", version: 2, source: "sketchboard", libraryItems: items });
}

export function parseLibrary(content: string): LibraryItems | null {
  try {
    const data = JSON.parse(content) as { libraryItems?: LibraryItems };
    return Array.isArray(data.libraryItems) ? data.libraryItems : null;
  } catch {
    return null;
  }
}
