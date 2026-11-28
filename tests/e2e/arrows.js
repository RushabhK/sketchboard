// ⇧⌘A makes selected arrows two-sided (and back), or flips the default for new arrows;
// the default carries to other tabs and the result is saved and exported.
run(async () => {
  (await waitFor(() => byText(".onboarding button", "Use"), 8000, "onboarding")).click();
  await waitFor(() => $$(".tree-row").length >= 3, 8000, "tree");
  const { docs, convertToExcalidrawElements } = window.__sbDebug;
  const api = pyapi();
  const p = await api.create_diagram("architecture", "Arrows", null);
  await docs.open(p);
  const ex = await waitFor(() => { const a = window.__sbDebug.excalidrawApi.current; return a && a.getAppState().name === p && a; }, 6000);
  await sleep(500);
  check("new arrows one-sided by default", ex.getAppState().currentItemStartArrowhead === null && ex.getAppState().currentItemEndArrowhead === "arrow");

  const els = convertToExcalidrawElements([
    { type: "arrow", x: 100, y: 100, width: 200, height: 0 },
    { type: "arrow", x: 100, y: 200, width: 200, height: 0, endArrowhead: "triangle" },
  ]);
  ex.updateScene({ elements: els, appState: { selectedElementIds: { [els[0].id]: true, [els[1].id]: true } }, captureUpdate: "IMMEDIATELY" });
  await sleep(400);
  await api.debug_key("a", ["cmd", "shift"]);
  const arrows = () => ex.getSceneElements().filter((e) => e.type === "arrow");
  await waitFor(() => arrows().every((a) => a.startArrowhead && a.endArrowhead), 3000, "two-sided");
  check("⇧⌘A makes selected arrows two-sided", true);
  check("keeps each arrow's head style", arrows()[1].startArrowhead === "triangle", arrows().map((a) => [a.startArrowhead, a.endArrowhead]));
  check("toast shown", !!byText(".toast", "2 arrows two-sided"));
  await api.debug_key("a", ["cmd", "shift"]);
  await waitFor(() => arrows().every((a) => !a.startArrowhead && a.endArrowhead), 3000, "one-sided again");
  check("⇧⌘A again makes them one-sided", true);
  await api.debug_key("z", ["cmd"]);
  await waitFor(() => arrows().every((a) => a.startArrowhead), 3000, "undo");
  check("undo restores two-sided", true);

  ex.updateScene({ appState: { selectedElementIds: {} } });
  await sleep(300);
  await api.debug_key("a", ["cmd", "shift"]);
  await waitFor(() => ex.getAppState().currentItemStartArrowhead === "arrow", 3000, "default two-sided");
  check("⇧⌘A with no selection flips default", !!byText(".toast", "New arrows are two-sided"));

  const saved = await waitFor(async () => JSON.parse((await api.read_diagram(p)).content).elements.filter((e) => e.startArrowhead).length === 2, 5000, "saved");
  check("saved to file", saved);

  const q = await api.create_diagram("architecture", "Second", null);
  await docs.open(q);
  const ex2 = await waitFor(() => { const a = window.__sbDebug.excalidrawApi.current; return a && a.getAppState().name === q && a; }, 6000);
  check("default carries to new tab", ex2.getAppState().currentItemStartArrowhead === "arrow", ex2.getAppState().currentItemStartArrowhead);
  await docs.close(q);
  await waitFor(() => window.__sbDebug.excalidrawApi.current?.getAppState().name === p, 6000, "back");
  await sleep(300);

  const items = await window.__sbDebug.excalidrawApi.current.updateLibrary({ libraryItems: [], merge: true });
  check("library has Two-way Arrow", items.some((i) => i.name === "Two-way Arrow" && i.elements[0].startArrowhead === "arrow"));

  menu("export-dialog");
  await waitFor(() => $(".modal"), 3000);
  [...$$(".modal .seg button")].find((b) => b.textContent === "SVG").click();
  await sleep(200);
  byText(".modal button", "Export…").click();
  await waitFor(() => byText(".toast", "Arrows.svg"), 10000, "svg export");
  check("svg export", true);
});
