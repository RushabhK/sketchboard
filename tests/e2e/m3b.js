run(async () => {
  // Relaunch against the same config: tabs restored, active tab restored.
  await waitFor(() => $$(".tab").length === 2, 8000, "restored tabs");
  check("tabs restored", true);
  check("active restored", $(".tab.active")?.textContent.includes("Beta"), $(".tab.active")?.textContent);
  check("theme restored light", document.documentElement.dataset.theme === "light");
});
