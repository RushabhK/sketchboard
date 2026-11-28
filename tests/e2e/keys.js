// Native menu key equivalents, delivered as real NSEvents (WKWebView first, then menu).
run(async () => {
  (await waitFor(() => byText(".onboarding button", "Use"), 8000, "onboarding")).click();
  await waitFor(() => $$(".tree-row").length >= 3, 8000, "tree");
  const { docs } = window.__sbDebug;
  const api = pyapi();
  const p = await api.create_diagram("practice", "Keys", null);
  await docs.open(p);
  const ex = await waitFor(() => { const a = window.__sbDebug.excalidrawApi.current; return a && a.getAppState().name === p && a; }, 6000);
  await sleep(500);

  await api.debug_key("E", ["cmd", "shift"]);
  await waitFor(() => $(".modal"), 4000, "⇧⌘E export dialog");
  check("⇧⌘E opens export dialog", true);
  key(window, "Escape");
  await waitFor(() => !$(".modal"), 2000, "dialog closed");

  // ⌘Z goes to Excalidraw (page handles it first), not to the menu.
  ex.updateScene({ elements: window.__sbDebug.convertToExcalidrawElements([{ type: "rectangle", x: 0, y: 0, width: 50, height: 50 }]), captureUpdate: "IMMEDIATELY" });
  await sleep(300);
  await api.debug_key("z", ["cmd"]);
  await waitFor(() => ex.getSceneElements().length === 0, 3000, "⌘Z undo");
  check("⌘Z undoes in canvas", true);
  await api.debug_key("z", ["cmd", "shift"]);
  await waitFor(() => ex.getSceneElements().length === 1, 3000, "⇧⌘Z redo");
  check("⇧⌘Z redoes", true);

  await api.debug_key("s", ["cmd"]);
  await waitFor(() => byText(".toast", "Saved"), 3000, "⌘S saved toast");
  check("⌘S saves (once)", $$(".toast").filter((t) => t.textContent === "Saved").length === 1);

  await api.debug_key("n", ["cmd"]);
  await waitFor(() => $(".rename-input"), 3000, "⌘N new diagram");
  check("⌘N new diagram", docs.tabList().length === 2);
  key($(".rename-input"), "Escape");
  await sleep(200);

  await api.debug_key("w", ["cmd"]);
  await waitFor(() => docs.tabList().length === 1, 3000, "⌘W closes tab");
  check("⌘W closes tab", true);

  await api.create_diagram("practice", "Second", null).then((q) => docs.open(q));
  await sleep(300);
  await api.debug_key("\t", ["ctrl"]);
  await waitFor(() => docs.activePath === p, 2000, "⌃Tab next tab");
  check("⌃Tab switches tab", true);

  await api.debug_key("s", ["cmd", "ctrl"]);
  await waitFor(() => !$(".sidebar"), 2000, "⌃⌘S hides sidebar");
  check("⌃⌘S toggles sidebar", true);
  check("no double toasts", seenToasts.filter((t) => t === "Saved").length === 1, seenToasts);
});
