import { setStatus } from "./status-view.js";

export function bindDebuggerEvents(context) {
  const { elements, appState, debuggerEngine, updateAllDiagnostics } = context;

  debuggerEngine.onLogChanged = () => {
    if (appState.activePane === "debug") {
      renderDebugLog(elements, debuggerEngine);
    }
  };

  elements.debugLevel.addEventListener("change", () => {
    debuggerEngine.setLevel(elements.debugLevel.value);
    elements.debugState.textContent = `Debug: ${elements.debugLevel.value}`;

    if (appState.activePane === "debug") {
      renderDebugLog(elements, debuggerEngine);
    }
  });

  elements.snapshotButton.addEventListener("click", () => {
    const snapshot = updateAllDiagnostics("manual", { includeDebugDetails: true });
    debuggerEngine.snapshot("manual-editor-state", snapshot);
    renderDebugPanels(elements, debuggerEngine, snapshot);
    setStatus(elements, "Snapshot captured.");
  });

  elements.exportDebugButton.addEventListener("click", () => exportDebugJson(elements, debuggerEngine));

  elements.clearDebugButton.addEventListener("click", () => {
    debuggerEngine.clear();
    renderDebugLog(elements, debuggerEngine);
    setStatus(elements, "Debug buffer cleared.");
  });
}

export function renderDebugPanels(elements, debuggerEngine, snapshot) {
  const categories = snapshot.categories || { note: "Open Debug or capture a snapshot to render category details." };
  elements.debugMetrics.textContent = JSON.stringify(snapshot.metrics, null, 2);
  elements.debugCategories.textContent = JSON.stringify(categories, null, 2);
  renderDebugLog(elements, debuggerEngine);
}

export function renderDebugLog(elements, debuggerEngine) {
  elements.debugLog.textContent = debuggerEngine.buffer
    .toArray()
    .slice(-80)
    .map((entry) => `[${entry.timestamp}] ${entry.level.toUpperCase()} ${entry.message} ${JSON.stringify(entry.data)}`)
    .join("\n");
}

function exportDebugJson(elements, debuggerEngine) {
  const payload = debuggerEngine.export();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `rich-text-debug-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  setStatus(elements, "Debug JSON exported.");
  debuggerEngine.log("info", "Debug JSON exported.");
}
