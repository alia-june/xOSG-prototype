import { createInitialAppState, DEFAULT_APP_STATE } from "./config/defaults.js";
import { applyCommandContextCombination, getConcreteCommandContextIds, loadCommandSeedsFromJson } from "./core/command-seed-loader.js";
import { OutOfBandDebugger } from "./core/debug-engine.js";
import { GenericTokenizer, configureDefaultTokenizerRules } from "./core/tokenizer.js";
import { collectDiagnosticsSnapshot } from "./core/diagnostics.js";
import { createEditorTextBuffer } from "./core/text-buffer.js";
import { createCommandHistoryNavigator } from "./core/command-history.js";
import { createAnimationFrameScheduler, createDebouncedFunction } from "./core/scheduler.js";
import { updatePromptMarker } from "./core/prompt-line.js";
import { collectElements } from "./ui/elements.js";
import { bindMenuEvents } from "./ui/menu-view.js";
import { bindToolbarEvents } from "./ui/toolbar-view.js";
import { bindEditorEvents } from "./ui/editor-view.js";
import { bindDebuggerEvents, renderDebugPanels } from "./ui/debug-view.js";
import { bindServerEvents } from "./ui/server-view.js";
import { bindSettingsEvents } from "./ui/settings-view.js";
import { renderStatus, setStatus } from "./ui/status-view.js";
import { closeAutocomplete, requestAutocompleteUpdate } from "./ui/autocomplete-view.js";

const appState = createInitialAppState();
const elements = collectElements();
const debuggerEngine = new OutOfBandDebugger({ level: "debug", bufferLimit: DEFAULT_APP_STATE.maximumDebugEntries });
const tokenizer = new GenericTokenizer();
configureDefaultTokenizerRules(tokenizer);
const textBuffer = createEditorTextBuffer({
  maximumCharacters: appState.maximumTextBufferCharacters
});
const commandHistory = createCommandHistoryNavigator({
  maximumEntries: appState.maximumCommandHistoryEntries
});

const scheduleDiagnosticsDebounced = createDebouncedFunction((reason) => {
  updateAllDiagnostics(reason, { includeDebugDetails: appState.activePane === "debug" });
}, appState.diagnosticsDebounceMs);

const scheduleAutocompleteDebounced = createDebouncedFunction((forceOpen) => {
  requestAutocompleteUpdate(context, forceOpen);
}, appState.autocompleteDebounceMs);

const schedulePromptMarkerRaf = createAnimationFrameScheduler(() => {
  updatePromptMarker(elements.editor, elements.promptMarker);
});

const context = {
  appState,
  elements,
  debuggerEngine,
  tokenizer,
  textBuffer,
  commandHistory,
  syncTextBuffer,
  markTextDirty: () => { textDirty = true; },
  cancelAutocompleteUpdate: () => scheduleAutocompleteDebounced.cancel(),
  closeAutocomplete: () => closeAutocomplete(context),
  requestAutocompleteUpdate: (forceOpen) => requestAutocompleteUpdate(context, forceOpen),
  scheduleAutocompleteUpdate: (forceOpen = false) => scheduleAutocompleteDebounced(forceOpen),
  updatePromptMarkerNow: () => updatePromptMarker(elements.editor, elements.promptMarker),
  schedulePromptMarkerUpdate: () => schedulePromptMarkerRaf(),
  updateAllDiagnostics,
  scheduleDiagnostics: (reason = "scheduled") => scheduleDiagnosticsDebounced(reason),
  flushScheduledDiagnostics: () => scheduleDiagnosticsDebounced.flush(),
  refreshServerStatus: null
};

let textDirty = true;
const observer = new MutationObserver(records => { if (records.some(r => r.type === "characterData" || [...r.addedNodes, ...r.removedNodes].some(n => !(n.nodeType === 1 && n.hasAttribute("data-cli-caret-probe"))))) textDirty = true; });
observer.observe(elements.editor, { childList: true, characterData: true, subtree: true });
window.addEventListener("error", event => debuggerEngine.log("error", "Unhandled browser error", { message: event.message }));
window.addEventListener("unhandledrejection", event => debuggerEngine.log("error", "Unhandled promise rejection", { message: String(event.reason) }));
bootApplication();

async function bootApplication() {
  await loadBuiltInCommandSeeds();
  initializeApplication();
}

async function loadBuiltInCommandSeeds() {
  try {
    const seedResult = await loadCommandSeedsFromJson(appState.commandSeedSourceUrl, {
      maximumSeeds: appState.maximumCommandSeeds
    });

    appState.commandSeedContexts = seedResult.contexts;
    appState.commandSeedMetadata = seedResult.metadata;
    appState.commandSeedLoadError = null;
    const defaultContextIds = appState.preferredCommandContextIds.length > 0
      ? appState.preferredCommandContextIds
      : getConcreteCommandContextIds(appState.commandSeedContexts);
    applyCommandContextCombination(appState, defaultContextIds);

    debuggerEngine.log("info", "Built-in command seed JSON loaded.", {
      sourceUrl: seedResult.metadata.sourceUrl,
      acceptedCommandCount: seedResult.metadata.acceptedCommandCount,
      rejectedCommandCount: seedResult.metadata.rejectedCommandCount,
      contextCount: seedResult.metadata.contextCount,
      activeContextId: appState.activeCommandContextId,
      activeContextIds: appState.activeCommandContextIds
    });
  } catch (error) {
    appState.predeterminedSuggestions = [];
    appState.commandSeedContexts = [];
    appState.commandSeedMetadata = null;
    appState.activeCommandContextId = "none";
    appState.activeCommandContextIds = [];
    appState.activeCommandContextLabel = "No context loaded";
    appState.activeCommandContextShell = "none";
    appState.activeCommandContextSummary = null;
    appState.commandSeedLoadError = error instanceof Error ? error.message : String(error);

    debuggerEngine.log("error", "Built-in command seed JSON failed to load.", {
      error: appState.commandSeedLoadError
    });
    setStatus(elements, "Command seed JSON failed to load; autocomplete will use current content only.");
  }
}

function initializeApplication() {
  syncTextBuffer("initial-load");
  bindMenuEvents(context);
  bindToolbarEvents(context);
  bindEditorEvents(context);
  bindDebuggerEvents(context);
  bindSettingsEvents(context);
  bindServerEvents(context);
  updateAllDiagnostics("initial-load", { includeDebugDetails: false });
  debuggerEngine.log("info", "Application initialized.");
}

function syncTextBuffer(reason = "manual-sync") {
  if (!textDirty && !observer.takeRecords().length) return textBuffer.getSnapshot();
  observer.takeRecords();
  textDirty = false;
  const snapshot = textBuffer.refreshFromEditor(elements.editor, reason);
  debuggerEngine.log("trace", "Text buffer synchronized from editor.", snapshot);
  return snapshot;
}

function updateAllDiagnostics(reason, options = {}) {
  syncTextBuffer(reason);
  const includeDebugDetails = Boolean(options.includeDebugDetails || appState.activePane === "debug");
  const snapshot = collectDiagnosticsSnapshot(reason, elements, tokenizer, appState, {
    textBuffer,
    includeCategories: includeDebugDetails,
    includeHtmlSize: includeDebugDetails
  });

  renderStatus(elements, debuggerEngine, snapshot);

  if (includeDebugDetails) {
    renderDebugPanels(elements, debuggerEngine, snapshot);
  }

  debuggerEngine.log("trace", "Diagnostics updated.", { reason, includeDebugDetails });
  return snapshot;
}
