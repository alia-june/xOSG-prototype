export function bindMenuEvents(context) {
  const { elements, appState, debuggerEngine } = context;

  elements.mainButton.addEventListener("click", () => setActivePane(context, "main"));
  elements.settingsButton.addEventListener("click", () => setActivePane(context, "settings"));
  elements.debugButton.addEventListener("click", () => setActivePane(context, "debug"));
  elements.serverButton.addEventListener("click", () => setActivePane(context, "server"));

  setActivePane(context, appState.activePane, { skipDiagnostics: true, preserveFocus: true });
  debuggerEngine.log("debug", "Menu events bound.");
}

function setActivePane(context, paneName, options = {}) {
  const { elements, appState, debuggerEngine, closeAutocomplete } = context;
  const normalizedPaneName = normalizePaneName(paneName);

  appState.activePane = normalizedPaneName;
  elements.appShell.classList.toggle("show-debug", normalizedPaneName === "debug");
  elements.appShell.classList.toggle("show-settings", normalizedPaneName === "settings");
  elements.appShell.classList.toggle("show-server", normalizedPaneName === "server");

  setButtonState(elements.mainButton, normalizedPaneName === "main");
  setButtonState(elements.settingsButton, normalizedPaneName === "settings");
  setButtonState(elements.debugButton, normalizedPaneName === "debug");
  setButtonState(elements.serverButton, normalizedPaneName === "server");
  setPageState(elements.mainPane, normalizedPaneName !== "main");
  setPageState(elements.settingsPane, normalizedPaneName !== "settings");
  setPageState(elements.debugPane, normalizedPaneName !== "debug");
  setPageState(elements.serverPane, normalizedPaneName !== "server");

  closeAutocomplete();
  if (normalizedPaneName === "main") context.schedulePromptMarkerUpdate();

  if (normalizedPaneName === "debug" && !options.skipDiagnostics && typeof context.updateAllDiagnostics === "function") {
    context.updateAllDiagnostics("debug-page-opened", { includeDebugDetails: true });
  }

  if (normalizedPaneName === "server" && !options.skipDiagnostics && typeof context.refreshServerStatus === "function") {
    context.refreshServerStatus("server-page-opened");
  }

  if (!options.preserveFocus) {
    focusFirstUsableControl(elements, normalizedPaneName);
  }

  debuggerEngine.log("debug", "Active page changed.", { paneName: normalizedPaneName });
}

function normalizePaneName(paneName) {
  if (paneName === "settings" || paneName === "debug" || paneName === "server") {
    return paneName;
  }

  return "main";
}

function setButtonState(button, isActive) {
  button.classList.toggle("active", isActive);
  button.setAttribute("aria-pressed", isActive ? "true" : "false");
}

function setPageState(pageElement, isHidden) {
  if (!pageElement) {
    return;
  }

  pageElement.setAttribute("aria-hidden", isHidden ? "true" : "false");
}

function focusFirstUsableControl(elements, paneName) {
  if (paneName === "settings") {
    elements.commandContextSwitches.focus({ preventScroll: true });
    return;
  }

  if (paneName === "debug") {
    elements.debugLevel.focus({ preventScroll: true });
    return;
  }

  if (paneName === "server") {
    elements.serverRefreshButton.focus({ preventScroll: true });
    return;
  }

  elements.editor.focus({ preventScroll: true });
}
