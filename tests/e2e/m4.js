run(async () => {
  (await waitFor(() => byText(".onboarding button", "Use"), 8000, "onboarding")).click();
  await waitFor(() => $$(".tree-row").length >= 3, 8000, "tree");
  const { docs, convertToExcalidrawElements } = window.__sbDebug;
  const api = pyapi();
  const path = await api.create_diagram("architecture", "Shortener", null);
  await docs.open(path);
  const ex = await waitFor(() => window.__sbDebug.excalidrawApi.current?.getAppState().name === path && window.__sbDebug.excalidrawApi.current, 6000, "api");
  const els = convertToExcalidrawElements([
    { type: "rectangle", id: "client", x: 0, y: 0, width: 160, height: 70, label: { text: "Client" }, backgroundColor: "#a5d8ff", fillStyle: "solid" },
    { type: "rectangle", id: "lb", x: 300, y: 0, width: 160, height: 70, label: { text: "Load Balancer" } },
    { type: "arrow", x: 165, y: 35, width: 130, height: 0, start: { id: "client" }, end: { id: "lb" } },
    { type: "text", x: 0, y: 120, text: "Hello PDF" },
  ]);
  ex.updateScene({ elements: els, captureUpdate: "IMMEDIATELY" });
  await sleep(1500); // autosave

  async function exportVia(action, expectName) {
    menu(action);
    const btn = await waitFor(() => byText(".modal button", "Export…"), 3000, "dialog " + action);
    btn.click();
    const t = await waitFor(() => byText(".toast", expectName), 15000, "toast " + expectName);
    return t.textContent;
  }
  check("png", (await exportVia("export-png", "Shortener.png")).includes("Shortener.png"));
  check("jpeg", (await exportVia("export-jpeg", "Shortener.jpg")).includes("jpg"));
  check("svg", (await exportVia("export-svg", "Shortener.svg")).includes("svg"));
  const pdfToast = await exportVia("export-pdf", "Shortener.pdf");
  check("pdf vector", !pdfToast.includes("raster"), pdfToast);
  check("excalidraw", (await exportVia("export-excalidraw", "Shortener.excalidraw")).includes("excalidraw"));

  // Selection only
  const clientId = ex.getSceneElements().find((e) => e.type === "rectangle").id;
  ex.updateScene({ appState: { selectedElementIds: { [clientId]: true } } });
  await sleep(200);
  menu("export-dialog");
  await waitFor(() => $(".modal"), 3000);
  const selBox = [...$$(".modal label.field")].find((l) => l.textContent.includes("Selection"))?.querySelector("input");
  check("selection preselected", selBox && selBox.checked && !selBox.disabled);
  byText(".modal button", "Export…").click();
  await waitFor(() => byText(".toast", "Shortener (selection).png"), 15000, "selection toast");
  check("selection export", true);

  menu("copy-png");
  await waitFor(() => byText(".toast", "Copied"), 8000, "copied");
  check("copy png", true);

  // Import (dialog answered by SKETCHBOARD_PROBE_IMPORT): a diagram + an image
  ex.updateScene({ appState: { selectedElementIds: {} } });
  const before = ex.getSceneElements().length;
  menu("import");
  await waitFor(() => docs.tabList().some((p) => p.endsWith("Imported.excalidraw")), 8000, "imported diagram tab");
  check("imported diagram", docs.tabList().includes("architecture/Imported.excalidraw"), docs.tabList());
  const ex2 = await waitFor(() => { const a = window.__sbDebug.excalidrawApi.current; return a && a.getAppState().name === docs.activePath && a; }, 5000);
  await waitFor(() => ex2.getSceneElements().some((e) => e.type === "image"), 6000, "image inserted");
  check("image inserted", true);
  const embedded = await waitFor(async () => {
    const saved = JSON.parse((await api.read_diagram(docs.activePath)).content);
    const files = Object.values(saved.files);
    return files.length === 1 && files[0].dataURL.startsWith("data:image/png") && saved.elements.some((e) => e.type === "image");
  }, 6000, "image saved").catch(() => false);
  check("image embedded in file", embedded);
  await snap("m4");
});
