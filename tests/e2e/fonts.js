// Cascadia Code is the default for new text, is selectable in Excalidraw's font picker,
// renders, and survives export.
run(async () => {
  (await waitFor(() => byText(".onboarding button", "Use"), 8000, "onboarding")).click();
  await waitFor(() => $$(".tree-row").length >= 3, 8000, "tree");
  const { docs, convertToExcalidrawElements } = window.__sbDebug;
  const api = pyapi();
  const p = await api.create_diagram("practice", "Fonts", null);
  await docs.open(p);
  const ex = await waitFor(() => { const a = window.__sbDebug.excalidrawApi.current; return a && a.getAppState().name === p && a; }, 6000);
  await sleep(500);
  check("Cascadia is the default for new text", ex.getAppState().currentItemFontFamily === 3, ex.getAppState().currentItemFontFamily);
  const els = convertToExcalidrawElements([{ type: "text", x: 100, y: 100, text: "const queue = new Queue();", fontSize: 24, fontFamily: 5 }]);
  ex.updateScene({ elements: els, appState: { selectedElementIds: { [els[0].id]: true } }, captureUpdate: "IMMEDIATELY" });
  await sleep(600);

  // Open the font picker from the properties panel and choose Cascadia.
  $$(".App-menu__left button").find((b) => b.title === "Show font picker" || b.getAttribute("aria-label") === "Show font picker").click();
  const option = await waitFor(() => $$("[role=dialog] button, .dropdown-menu button, .FontPicker__container button, [data-testid] button, button")
    .find((b) => b.textContent.trim().startsWith("Cascadia")), 4000, "Cascadia option");
  check("Cascadia listed in picker", true);
  option.click();
  await sleep(800);
  const text = ex.getSceneElements().find((e) => e.type === "text");
  check("fontFamily is Cascadia (3)", text.fontFamily === 3, text.fontFamily);
  check("Cascadia font loaded", [...document.fonts].some((f) => f.family.includes("Cascadia") && f.status === "loaded"),
        [...new Set([...document.fonts].map((f) => f.family + ":" + f.status))]);

  // Switch to Excalifont, then open another tab: the session choice carries over.
  ex.updateScene({ appState: { currentItemFontFamily: 5 } });
  await sleep(300);
  const q = await api.create_diagram("practice", "Second", null);
  await docs.open(q);
  const ex2 = await waitFor(() => { const a = window.__sbDebug.excalidrawApi.current; return a && a.getAppState().name === q && a; }, 6000);
  check("session font carries to new tab", ex2.getAppState().currentItemFontFamily === 5, ex2.getAppState().currentItemFontFamily);
  await docs.close(q);
  await waitFor(() => window.__sbDebug.excalidrawApi.current?.getAppState().name === p, 6000, "back to first tab");

  // Saved in the file, and exported with the font embedded.
  const saved = await waitFor(async () => JSON.parse((await api.read_diagram(p)).content).elements.find((e) => e.type === "text")?.fontFamily === 3, 5000, "saved");
  check("saved to file", saved);
  const ex3 = window.__sbDebug.excalidrawApi.current;
  key(document.body, "Escape"); // close the picker
  await sleep(200);
  ex3.updateScene({ appState: { selectedElementIds: {} } });
  await sleep(300);
  menu("export-dialog");
  await waitFor(() => $(".modal"), 3000);
  [...$$(".modal .seg button")].find((b) => b.textContent === "SVG").click();
  await sleep(200);
  byText(".modal button", "Export…").click();
  await waitFor(() => byText(".toast", "Fonts.svg"), 10000, "svg export");
  menu("export-dialog");
  await waitFor(() => $(".modal"), 3000);
  [...$$(".modal .seg button")].find((b) => b.textContent === "PDF").click();
  await sleep(200);
  byText(".modal button", "Export…").click();
  const pdfToast = await waitFor(() => byText(".toast", "Fonts.pdf"), 15000, "pdf export");
  check("pdf is vector", !pdfToast.textContent.includes("raster"), pdfToast.textContent);
  await sleep(300);
  ex3.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.6 });
  await sleep(600);
  await snap("fonts");
});
