// Two-sided arrows: ⇧⌘A puts arrowheads on both ends of the selected arrows (or back to one),
// and with nothing selected flips the default for new arrows.

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawArrowElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

const isTwoSided = (a: { startArrowhead: unknown; endArrowhead: unknown }) => !!a.startArrowhead && !!a.endArrowhead;

/** Returns a short message describing what changed. */
export function toggleTwoSidedArrows(ex: ExcalidrawImperativeAPI): string {
  const state = ex.getAppState();
  const elements = ex.getSceneElements();
  const arrows = elements.filter(
    (el) => el.type === "arrow" && !!state.selectedElementIds[el.id],
  ) as ExcalidrawArrowElement[];

  if (!arrows.length) {
    const twoSided = !isTwoSided({ startArrowhead: state.currentItemStartArrowhead, endArrowhead: state.currentItemEndArrowhead });
    const head = state.currentItemEndArrowhead ?? "arrow";
    ex.updateScene({
      appState: { currentItemStartArrowhead: twoSided ? head : null, currentItemEndArrowhead: head },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    return twoSided ? "New arrows are two-sided" : "New arrows are one-sided";
  }

  // Mixed selection: make them all two-sided first.
  const twoSided = !arrows.every(isTwoSided);
  const ids = new Set(arrows.map((a) => a.id));
  ex.updateScene({
    elements: elements.map((el) => {
      if (!ids.has(el.id)) return el;
      const a = el as ExcalidrawArrowElement;
      const head = a.endArrowhead ?? a.startArrowhead ?? "arrow";
      return newElementWith(a, twoSided ? { startArrowhead: head, endArrowhead: head } : { startArrowhead: null, endArrowhead: head });
    }),
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  const n = arrows.length === 1 ? "Arrow" : `${arrows.length} arrows`;
  return `${n} ${twoSided ? "two-sided" : "one-sided"}`;
}
