// Helpers shared by the end-to-end probe scripts. Concatenated before each probe.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 8000, label = "condition") {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { const v = await fn(); if (v) return v; } catch (e) {}
    await sleep(100);
  }
  throw new Error("timeout waiting for " + label);
}
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const byText = (sel, text) => $$(sel).find((el) => el.textContent.trim().includes(text));
const menu = (action) => window.__sb.emit("menu", { action });
const pyapi = () => window.pywebview.api;
function key(el, k, opts = {}) {
  el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...opts }));
}
const results = {};
const seenToasts = [];
new MutationObserver(() => $$(".toast").forEach((t) => { if (!seenToasts.includes(t.textContent)) seenToasts.push(t.textContent); }))
  .observe(document.body, { childList: true, subtree: true });
function check(name, cond, extra) { results[name] = cond ? "ok" : "FAIL" + (extra !== undefined ? " " + JSON.stringify(extra) : ""); }
async function run(fn) {
  try { await fn(); } catch (e) { results.__error = String(e) + " @ " + (e && e.stack); }
  if (Object.values(results).some((v) => v !== "ok") || results.__error) results.__toasts = seenToasts;
  const failed = Object.entries(results).filter(([k, v]) => v !== "ok");
  return { passed: failed.length === 0, results };
}
const snap = (name) => pyapi().debug_snapshot(name);
