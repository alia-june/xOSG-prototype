export function collectElements() {
  const elements = {
    appShell: byId("appShell"),
    mainButton: byId("mainButton"),
    settingsButton: byId("settingsButton"),
    debugButton: byId("debugButton"),
    serverButton: byId("serverButton"),
    mainPane: byId("mainPane"),
    settingsPane: byId("settingsPane"),
    debugPane: byId("debugPane"),
    serverPane: byId("serverPane"),
    editor: byId("editor"),
    editorScrollHost: byId("editorScrollHost"),
    promptMarker: byId("promptMarker"),
    autocompletePopup: byId("autocompletePopup"),

    // Optional toolbar controls. The clean CLI-oriented UI intentionally omits
    // these controls while retaining the existing UI handler module boundary.
    blockFormat: optionalById("blockFormat"),
    insertLinkButton: optionalById("insertLinkButton"),
    insertImageButton: optionalById("insertImageButton"),
    imageInput: optionalById("imageInput"),
    insertTokenButton: optionalById("insertTokenButton"),
    insertCardButton: optionalById("insertCardButton"),
    clearButton: optionalById("clearButton"),

    statusMessage: byId("statusMessage"),
    wordCount: byId("wordCount"),
    objectCount: byId("objectCount"),
    debugState: byId("debugState"),
    debugLevel: byId("debugLevel"),
    debugMetrics: byId("debugMetrics"),
    debugCategories: byId("debugCategories"),
    debugLog: byId("debugLog"),
    snapshotButton: byId("snapshotButton"),
    exportDebugButton: byId("exportDebugButton"),
    clearDebugButton: byId("clearDebugButton"),
    commandContextSwitches: byId("commandContextSwitches"),
    commandContextSummary: byId("commandContextSummary"),
    seedListInput: byId("seedListInput"),
    applySeedListButton: byId("applySeedListButton"),
    minimumWordLength: byId("minimumWordLength"),
    maximumSuggestions: byId("maximumSuggestions"),
    applyTokenizerSettingsButton: byId("applyTokenizerSettingsButton"),

    serverConnectionState: byId("serverConnectionState"),
    serverUrlValue: byId("serverUrlValue"),
    serverRootValue: byId("serverRootValue"),
    serverControlApiValue: byId("serverControlApiValue"),
    serverRequestCountValue: byId("serverRequestCountValue"),
    serverUptimeValue: byId("serverUptimeValue"),
    serverControlMessage: byId("serverControlMessage"),
    serverRefreshButton: byId("serverRefreshButton"),
    serverOpenButton: byId("serverOpenButton"),
    serverCopyUrlButton: byId("serverCopyUrlButton"),
    serverStopButton: byId("serverStopButton"),
    serverJsonRequest: byId("serverJsonRequest"),
    serverJsonResponse: byId("serverJsonResponse"),
    serverSendJsonButton: byId("serverSendJsonButton"),
    serverLoadStatusJsonButton: byId("serverLoadStatusJsonButton"),
    serverLoadOpenJsonButton: byId("serverLoadOpenJsonButton"),
    serverLoadShutdownJsonButton: byId("serverLoadShutdownJsonButton")
  };

  return Object.freeze(elements);
}

function byId(id) {
  const element = document.getElementById(id);

  if (!element) {
    throw new Error(`Required UI element was not found: ${id}`);
  }

  return element;
}

function optionalById(id) {
  return document.getElementById(id);
}
