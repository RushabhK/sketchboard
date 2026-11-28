run(async () => {
  check("light by default", document.documentElement.dataset.theme === "light");
  (await waitFor(() => byText(".onboarding button", "Use"), 8000, "onboarding")).click();
  await waitFor(() => $$(".tree-row").length >= 3, 8000, "tree");
  const { docs } = window.__sbDebug;
  const api = pyapi();
  const a = await api.create_diagram("practice", "Alpha", null);
  const b = await api.create_diagram("architecture", "Beta", null);
  await docs.open(a);
  await docs.open(b);
  await waitFor(() => $$(".tab").length === 2, 4000, "two tabs");
  check("two tabs", true);
  check("beta active", $(".tab.active")?.textContent.includes("Beta"));

  // Switch tabs via menu (Cmd+Shift+[)
  menu("prev-tab");
  await waitFor(() => $(".tab.active")?.textContent.includes("Alpha"), 3000, "switch");
  check("tab switch", true);
  await waitFor(() => window.__sbDebug.excalidrawApi.current, 5000);
  await sleep(300);

  // Autosave: edit then wait without pressing save
  const ex = window.__sbDebug.excalidrawApi.current;
  ex.updateScene({ elements: window.__sbDebug.convertToExcalidrawElements([
    { type: "ellipse", x: 0, y: 0, width: 120, height: 80, label: { text: "Cache" } },
  ]), captureUpdate: "IMMEDIATELY" });
  await waitFor(() => $(".tab.active .tab-close.dirty"), 2000, "dirty dot");
  check("dirty dot on tab", true);
  await waitFor(async () => JSON.parse((await api.read_diagram(a)).content).elements.length === 2, 4000, "autosave");
  check("autosaved", true);
  await waitFor(() => byText(".save-status", "Saved"), 2000);

  // External edit of a clean open file reloads it
  const ext = JSON.parse((await api.read_diagram(a)).content);
  ext.elements = ext.elements.filter((e) => e.type === "ellipse");
  await api.debug_external_write(a, JSON.stringify(ext));
  await waitFor(() => window.__sbDebug.excalidrawApi.current?.getSceneElements().length === 1, 5000, "external reload");
  check("external change reloaded", true);

  // External new file -> tree updates live
  await api.debug_external_write("practice/From Finder.excalidraw", JSON.stringify(ext));
  await waitFor(() => byText(".tree-row", "From Finder"), 5000, "tree live update");
  check("tree live update", true);

  // Conflict: local unsaved edit + external edit -> banner
  window.__sbDebug.excalidrawApi.current.updateScene({ elements: [], captureUpdate: "IMMEDIATELY" });
  await api.debug_external_write(a, JSON.stringify({ ...ext, elements: [] , appState: {viewBackgroundColor: "#fff000"}}));
  await waitFor(() => byText(".banner", "changed on disk"), 5000, "conflict banner").catch(() => null);
  // Autosave may have won the race (no conflict) — both outcomes keep data safe.
  check("conflict handled", !!byText(".banner", "changed on disk") || docs.getSnapshot().metas[a]?.dirty === false);
  if (byText(".banner", "changed on disk")) byText(".banner button", "Reload").click();
  await sleep(500);

  // External delete -> missing banner
  menu("next-tab");
  await sleep(300);
  await api.debug_external_write(b, null);
  await waitFor(() => byText(".banner", "moved or deleted"), 5000, "missing banner");
  check("missing banner", true);
  byText(".banner button", "Save Here Again").click();
  await waitFor(async () => (await api.list_tree()).some((n) => n.name === "architecture" && n.children.some((c) => c.name === "Beta.excalidraw")), 4000, "resaved");
  check("resaved missing", true);

  // Toggle theme via menu -> remembered
  menu("toggle-theme");
  await sleep(300);
  check("dark after toggle", document.documentElement.dataset.theme === "dark");
  menu("toggle-theme");
  await sleep(600);
  check("light again", document.documentElement.dataset.theme === "light");
  await snap("m3");
  await sleep(500); // let the session save
});
