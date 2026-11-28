run(async () => {
  (await waitFor(() => byText(".onboarding button", "Use"), 8000, "onboarding")).click();
  await waitFor(() => $$(".tree-row").length >= 3, 8000, "tree");
  const api = pyapi();
  const { docs } = window.__sbDebug;
  await waitFor(async () => (await api.list_templates()).length === 1, 5000, "template seeded");
  check("template seeded", (await api.list_templates())[0].name === "System Design Interview.excalidraw");

  // New from template (Shift+Cmd+N)
  byText(".tree-row", "practice").click();
  await sleep(100);
  menu("new-from-template");
  const item = await waitFor(() => byText(".modal .list-item", "System Design Interview"), 4000, "picker");
  check("picker lists blank", !!byText(".modal .list-item", "Blank board"));
  item.click();
  await waitFor(() => docs.activePath === "practice/System Design Interview.excalidraw", 5000, "created from template");
  const rename = await waitFor(() => $(".rename-input"), 3000);
  rename.value = "Design Twitter";
  key(rename, "Enter");
  await waitFor(() => docs.activePath === "practice/Design Twitter.excalidraw", 4000, "renamed");
  const ex = await waitFor(() => { const a = window.__sbDebug.excalidrawApi.current; return a && a.getAppState().name === docs.activePath && a; }, 6000);
  await sleep(800);
  const frames = ex.getSceneElements().filter((e) => e.type === "frame").map((e) => e.name);
  check("six frames", frames.length === 6, frames);
  check("frame names", ["Requirements", "Estimations", "API", "Data Model", "High-Level Design", "Deep Dives"].every((n) => frames.some((f) => f.includes(n))), frames);
  ex.scrollToContent(undefined, { fitToContent: true });
  await sleep(500);
  await snap("m5-template");

  // Library: open the sidebar and count items
  ex.toggleSidebar({ name: "default", tab: "library", force: true });
  await waitFor(() => $$(".library-unit").length >= 11, 5000, "library units").catch(() => {});
  check("library items", $$(".library-unit").length === 11, $$(".library-unit").length);
  await sleep(500);
  await snap("m5-library");
  ex.toggleSidebar({ name: "default", force: false });

  const saved = await waitFor(() => api.load_library(), 4000, "library saved").catch(() => null);
  check("library persisted", saved && JSON.parse(saved).libraryItems.length === 11);

  // Timer
  menu("timer-45");
  await sleep(1200);
  const t = $(".timer")?.textContent || "";
  check("timer running", /4[45]:\d\d/.test(t), t);
  menu("timer-stop");
  await sleep(300);
  check("timer stopped", !$(".timer"));
});
