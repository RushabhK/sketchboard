// The "Greenfield System" template, for designing a new system from scratch. Generated
// once into the workspace's templates/ folder (a normal .excalidraw file you can edit).

import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import { serializeScene } from "./scene";

type Skeleton = Parameters<typeof convertToExcalidrawElements>[0] extends readonly (infer T)[] | null ? T : never;

export const STARTER_TEMPLATE_NAME = "Greenfield System";

const ZONES: { name: string; x: number; y: number; w: number; h: number; hint: string }[] = [
  { name: "1. Requirements", x: 40, y: 40, w: 560, h: 420, hint: "Functional:\n- \n- \n\nNon-functional:\n- scale / latency / availability\n- consistency\n\nOut of scope:\n- " },
  { name: "2. Estimations", x: 640, y: 40, w: 560, h: 420, hint: "DAU / MAU:\nRead : write ratio:\nQPS (avg / peak):\nStorage per year:\nBandwidth:" },
  { name: "3. API", x: 1240, y: 40, w: 560, h: 420, hint: "POST /...\nGET /...\n\nRequest / response, auth, pagination" },
  { name: "4. Data Model", x: 40, y: 500, w: 760, h: 520, hint: "Entities, keys, indexes\nSQL vs NoSQL and why\nSharding / partition key" },
  { name: "5. High-Level Design", x: 840, y: 500, w: 960, h: 520, hint: "Client → LB → services → data stores\n(drag components from the Library)" },
  { name: "6. Deep Dives", x: 40, y: 1060, w: 1760, h: 460, hint: "Bottlenecks, caching, consistency, failure modes, scaling, monitoring, trade-offs" },
];

export function greenfieldTemplate(): string {
  const skeletons: Skeleton[] = [];
  ZONES.forEach((z, i) => {
    const hintId = `hint-${i}`;
    skeletons.push({
      type: "text",
      id: hintId,
      x: z.x + 24,
      y: z.y + 28,
      text: z.hint,
      fontSize: 16,
      strokeColor: "#868e96",
    } as Skeleton);
    skeletons.push({ type: "frame", name: z.name, x: z.x, y: z.y, width: z.w, height: z.h, children: [hintId] } as Skeleton);
  });
  // Hints are fixed-width boxes sized to their frame: the template may be generated before
  // Excalidraw has loaded its fonts, and auto-sized text would be measured (and clipped)
  // with a fallback font.
  const widths = new Map(ZONES.map((z, i) => [`hint-${i}`, z.w - 48]));
  const elements = convertToExcalidrawElements(skeletons, { regenerateIds: false }).map((el) =>
    el.type === "text" && widths.has(el.id) ? { ...el, autoResize: false, width: widths.get(el.id)! } : el,
  );
  return serializeScene({ elements, appState: { viewBackgroundColor: "#ffffff", gridModeEnabled: false }, files: {} });
}
