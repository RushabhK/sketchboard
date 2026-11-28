run(async () => {
  // Onboarding -> default workspace
  const useBtn = await waitFor(() => byText(".onboarding button", "Use"), 8000, "onboarding");
  useBtn.click();
  await waitFor(() => $$(".tree-row").length >= 3, 8000, "tree");
  check("default folders", ["architecture", "practice", "templates"].every((n) => byText(".tree-row", n)));

  // New diagram via menu -> inline rename
  byText(".tree-row", "practice").click();
  await sleep(100);
  menu("new-diagram");
  const input = await waitFor(() => $(".rename-input"), 5000, "rename input");
  input.value = "Probe Board";
  key(input, "Enter");
  await waitFor(() => byText(".tree-row", "Probe Board"), 5000, "renamed row");
  check("created+renamed", true);
  await waitFor(() => window.__sbDebug.excalidrawApi.current, 8000, "excalidraw api");
  const { docs, excalidrawApi, convertToExcalidrawElements } = window.__sbDebug;
  check("active path", docs.activePath === "practice/Probe Board.excalidraw", docs.activePath);

  // Draw something -> unsaved -> Cmd+S (menu save) -> saved on disk
  const ex = excalidrawApi.current;
  ex.updateScene({ elements: convertToExcalidrawElements([
    { type: "rectangle", x: 100, y: 100, width: 200, height: 100, label: { text: "API" } },
  ]), captureUpdate: "IMMEDIATELY" });
  await waitFor(() => byText(".save-status", "Unsaved"), 4000, "unsaved");
  check("unsaved indicator", true);
  menu("save");
  await waitFor(() => byText(".save-status", "Saved"), 4000, "saved");
  const disk = JSON.parse((await pyapi().read_diagram("practice/Probe Board.excalidraw")).content);
  check("saved to disk", disk.type === "excalidraw" && disk.elements.length === 2, disk.elements.length);

  // Close and reopen: content loads from Python
  await docs.close(docs.activePath);
  await waitFor(() => byText(".empty-state", "No diagram open"), 4000, "closed");
  byText(".tree-row", "Probe Board").click();
  await waitFor(() => docs.getSnapshot().metas["practice/Probe Board.excalidraw"]?.status === "ready", 4000);
  await sleep(500);
  check("reloaded elements", excalidrawApi.current.getSceneElements().length === 2);

  // Path traversal rejected by Python
  let rejected = false;
  try { await pyapi().read_diagram("../../../etc/passwd"); } catch (e) { rejected = true; }
  check("traversal rejected", rejected);

  // Rename through the API path used by the tree + folder move
  await pyapi().create_folder("", "moved");
  const moved = await pyapi().move("practice/Probe Board.excalidraw", "moved");
  docs.rename("practice/Probe Board.excalidraw", moved);
  check("move keeps tab", docs.activePath === "moved/Probe Board.excalidraw", docs.activePath);
  await sleep(1500);
  await snap("m2");
  check("fonts loaded", [...document.fonts].some((f) => f.family.includes("Excalifont") && f.status === "loaded"),
        [...new Set([...document.fonts].map((f) => f.family + ":" + f.status))]);
});
