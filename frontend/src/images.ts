import { CaptureUpdateAction, convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { FileId } from "@excalidraw/excalidraw/element/types";
import type { BinaryFileData, DataURL, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { ImportedImage } from "./bridge";

const MAX_SIZE = 640;

function naturalSize(dataURL: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 400, height: img.naturalHeight || 300 });
    img.onerror = () => reject(new Error("Could not read image"));
    img.src = dataURL;
  });
}

/** Inserts images at the centre of the viewport, side by side. */
export async function insertImages(ex: ExcalidrawImperativeAPI, images: ImportedImage[]): Promise<void> {
  const st = ex.getAppState();
  const zoom = st.zoom.value;
  let x = st.width / 2 / zoom - st.scrollX;
  const cy = st.height / 2 / zoom - st.scrollY;
  const files: BinaryFileData[] = [];
  const skeletons = [];
  for (const image of images) {
    const size = await naturalSize(image.dataURL);
    const ratio = Math.min(1, MAX_SIZE / Math.max(size.width, size.height));
    const width = size.width * ratio;
    const height = size.height * ratio;
    const id = crypto.randomUUID() as FileId;
    files.push({ id, dataURL: image.dataURL as DataURL, mimeType: image.mime as BinaryFileData["mimeType"], created: Date.now() });
    skeletons.push({ type: "image" as const, fileId: id, x: x - width / 2, y: cy - height / 2, width, height });
    x += width + 24;
  }
  ex.addFiles(files);
  const added = convertToExcalidrawElements(skeletons);
  ex.updateScene({
    elements: [...ex.getSceneElementsIncludingDeleted(), ...added],
    appState: { selectedElementIds: Object.fromEntries(added.map((e) => [e.id, true])) },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}
