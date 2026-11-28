// Renders the README screenshot: a sample service architecture in a neutral workspace.
run(async () => {
  (await waitFor(() => byText(".onboarding button", "Use"), 8000, "onboarding")).click();
  await waitFor(() => byText(".tree-row", "platform"), 8000, "tree");
  const { docs, convertToExcalidrawElements } = window.__sbDebug;
  await docs.open("payments/Checkout flow.excalidraw");
  await docs.open("platform/Overview.excalidraw");
  const ex = await waitFor(() => { const a = window.__sbDebug.excalidrawApi.current; return a && a.getAppState().name === docs.activePath && a; }, 8000, "api");
  await sleep(800);

  // Text is measured when elements are created, so the font must be loaded first.
  await document.fonts.load("20px Excalifont", "Checkout platform");
  await sleep(300);
  const base = { strokeColor: "#1e1e1e", fillStyle: "solid", roughness: 1, strokeWidth: 2 };
  const node = (id, type, x, y, w, h, text, bg, extra = {}) =>
    ({ id, type, x, y, width: w, height: h, backgroundColor: bg, roundness: type === "rectangle" ? { type: 3 } : null, label: { text, fontSize: 20, fontFamily: 5 }, ...base, ...extra });
  const arrow = (from, to, [x1, y1], [x2, y2], text) =>
    ({ type: "arrow", x: x1, y: y1, points: [[0, 0], [x2 - x1, y2 - y1]], start: { id: from }, end: { id: to }, ...base, ...(text ? { label: { text, fontSize: 16, fontFamily: 5 } } : {}) });
  const els = [
    { type: "text", x: 0, y: -90, text: "Checkout platform: high-level architecture", fontSize: 30, fontFamily: 5, strokeColor: "#1e1e1e" },
    node("cdn", "ellipse", 0, 20, 170, 80, "CDN", "#c5f6fa"),
    node("client", "rectangle", 0, 200, 170, 80, "Web & Mobile\nClients", "#e7f5ff"),
    node("lb", "diamond", 250, 185, 190, 110, "Load\nBalancer", "#fff3bf"),
    node("gw", "rectangle", 520, 200, 190, 80, "API Gateway", "#e5dbff"),
    node("orders", "rectangle", 800, 20, 190, 80, "Orders Service", "#d3f9d8"),
    node("payments", "rectangle", 800, 200, 190, 80, "Payments Service", "#d3f9d8"),
    node("catalog", "rectangle", 800, 380, 190, 80, "Catalog Service", "#d3f9d8"),
    node("ordersdb", "ellipse", 1080, 20, 180, 80, "Orders DB", "#d0ebff"),
    node("queue", "rectangle", 1080, 200, 180, 80, "Event Queue", "#fff4e6", { roundness: null }),
    node("cache", "rectangle", 1080, 380, 180, 80, "Cache", "#ffe3e3", { strokeStyle: "dashed" }),
    node("worker", "rectangle", 1350, 200, 180, 80, "Workers", "#ebfbee"),
    node("blob", "rectangle", 1350, 380, 180, 80, "Object Storage", "#f1f3f5"),
    arrow("client", "cdn", [85, 195], [85, 105], "static"),
    arrow("client", "lb", [175, 240], [245, 240]),
    arrow("lb", "gw", [445, 240], [515, 240]),
    arrow("gw", "orders", [715, 225], [795, 60]),
    arrow("gw", "payments", [715, 240], [795, 240]),
    arrow("gw", "catalog", [715, 255], [795, 420]),
    arrow("orders", "ordersdb", [995, 60], [1075, 60]),
    arrow("payments", "queue", [995, 240], [1075, 240], "events"),
    arrow("catalog", "cache", [995, 420], [1075, 420]),
    arrow("queue", "worker", [1265, 240], [1345, 240]),
    arrow("worker", "blob", [1440, 285], [1440, 375], "receipts"),
  ];
  ex.updateScene({ elements: convertToExcalidrawElements(els), captureUpdate: "IMMEDIATELY" });
  await sleep(500);
  ex.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.9 });
  await waitFor(() => byText(".save-status", "Saved"), 6000, "saved");
  await sleep(1500);
  await snap("sketchboard");
  check("shot", true);
});
