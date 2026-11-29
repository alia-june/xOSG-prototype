import { applyCommandContextCombination, createRuntimeCommandContext, getConcreteCommandContexts, upsertCommandContext } from "../core/command-seed-loader.js";
import { clampInteger } from "../core/security.js";
import { setStatus } from "./status-view.js";

export function bindSettingsEvents(context) {
  const { elements, appState, debuggerEngine, requestAutocompleteUpdate, updateAllDiagnostics } = context;

  renderCommandContextControls(context);

  elements.commandContextSwitches.addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLInputElement) || event.target.type !== "checkbox") {
      return;
    }

    try {
      const selectedContextIds = readSelectedCommandContextIds(elements.commandContextSwitches);
      const selectedContext = applyCommandContextCombination(appState, selectedContextIds);
      renderCommandContextControls(context);
      updateAllDiagnostics("autocomplete-context-combination-changed");
      requestAutocompleteUpdate(true);
      setStatus(elements, `Autocomplete contexts: ${selectedContext.selectedContextCount} selected, ${selectedContext.acceptedCommandCount} commands.`);
      debuggerEngine.log("info", "Autocomplete command context combination changed.", {
        contextIds: selectedContext.ids,
        label: selectedContext.label,
        shell: selectedContext.shell,
        commandCount: selectedContext.acceptedCommandCount
      });
    } catch (error) {
      debuggerEngine.log("error", "Autocomplete command context combination change failed.", {
        error: error instanceof Error ? error.message : String(error)
      });
    }
  });

  elements.applySeedListButton.addEventListener("click", () => {
    const runtimeContext = createRuntimeCommandContext(elements.seedListInput.value.split(/\r?\n/));
    appState.commandSeedContexts = upsertCommandContext(appState.commandSeedContexts, runtimeContext);

    const selectedContextIds = new Set(appState.activeCommandContextIds || []);
    selectedContextIds.add(runtimeContext.id);
    const selectedContext = applyCommandContextCombination(appState, Array.from(selectedContextIds));
    renderCommandContextControls(context);

    debuggerEngine.log("info", "Runtime autocomplete command context applied.", {
      acceptedCommandCount: runtimeContext.acceptedCommandCount,
      rejectedCommandCount: runtimeContext.rejectedCommandCount,
      activeContextIds: selectedContext.ids
    });
    setStatus(elements, `Runtime context added: ${runtimeContext.acceptedCommandCount} accepted, ${runtimeContext.rejectedCommandCount} rejected.`);
    updateAllDiagnostics("runtime-context-applied");
    requestAutocompleteUpdate(true);
  });

  elements.applyTokenizerSettingsButton.addEventListener("click", () => {
    appState.minimumWordLength = clampInteger(elements.minimumWordLength.value, 1, 64, 1);
    appState.maximumSuggestions = clampInteger(elements.maximumSuggestions.value, 3, 50, 16);
    elements.minimumWordLength.value = String(appState.minimumWordLength);
    elements.maximumSuggestions.value = String(appState.maximumSuggestions);

    debuggerEngine.log("info", "Tokenizer settings updated.", {
      minimumWordLength: appState.minimumWordLength,
      maximumSuggestions: appState.maximumSuggestions
    });
    updateAllDiagnostics("settings-updated");
    requestAutocompleteUpdate(true);
  });
}

function renderCommandContextControls(context) {
  const { elements, appState } = context;
  const activeContextIds = new Set(appState.activeCommandContextIds || []);
  const concreteContexts = getConcreteCommandContexts(appState.commandSeedContexts);

  renderCommandContextSwitches(elements.commandContextSwitches, concreteContexts, activeContextIds);
  elements.seedListInput.value = appState.predeterminedSuggestions.join("\n");
  elements.seedListInput.dataset.source = activeContextIds.size > 0 ? "combined-contexts" : "no-contexts-selected";
  elements.seedListInput.title = buildSeedListTitle(appState, concreteContexts, activeContextIds);
  elements.commandContextSummary.textContent = buildCommandContextSummary(appState, concreteContexts, activeContextIds);
}

function renderCommandContextSwitches(hostElement, contexts, activeContextIds) {
  hostElement.innerHTML = "";

  if (!Array.isArray(contexts) || contexts.length === 0) {
    const emptyNotice = document.createElement("div");
    emptyNotice.className = "context-empty-note";
    emptyNotice.textContent = "No JSON command contexts loaded.";
    hostElement.appendChild(emptyNotice);
    return;
  }

  for (const commandContext of contexts) {
    const switchId = `command-context-switch-${commandContext.id}`;
    const row = document.createElement("label");
    row.className = "context-switch-row";
    row.htmlFor = switchId;

    const input = document.createElement("input");
    input.id = switchId;
    input.type = "checkbox";
    input.value = commandContext.id;
    input.checked = activeContextIds.has(commandContext.id);
    input.dataset.contextId = commandContext.id;

    const visualSwitch = document.createElement("span");
    visualSwitch.className = "context-switch-visual";
    visualSwitch.setAttribute("aria-hidden", "true");

    const textHost = document.createElement("span");
    textHost.className = "context-switch-text";

    const label = document.createElement("span");
    label.className = "context-switch-label";
    label.textContent = commandContext.label;

    const meta = document.createElement("span");
    meta.className = "context-switch-meta";
    meta.textContent = `${commandContext.shell} | ${commandContext.acceptedCommandCount} commands | ${commandContext.id}`;

    textHost.append(label, meta);
    row.append(input, visualSwitch, textHost);
    hostElement.appendChild(row);
  }
}

function readSelectedCommandContextIds(hostElement) {
  return Array.from(hostElement.querySelectorAll('input[type="checkbox"][data-context-id]:checked'))
    .map((input) => input.dataset.contextId)
    .filter(Boolean);
}

function buildSeedListTitle(appState, contexts, activeContextIds) {
  if (appState.commandSeedLoadError) {
    return `Command seed JSON load error: ${appState.commandSeedLoadError}`;
  }

  if (activeContextIds.size === 0) {
    return "No built-in command context is selected. Autocomplete can still use current editor content.";
  }

  const selected = contexts.filter((context) => activeContextIds.has(context.id));
  const commandCount = appState.predeterminedSuggestions.length;
  return `${selected.length} context(s) selected — ${commandCount} active commands.`;
}

function buildCommandContextSummary(appState, contexts, activeContextIds) {
  if (appState.commandSeedLoadError) {
    return `JSON load error: ${appState.commandSeedLoadError}`;
  }

  const source = appState.commandSeedMetadata ? appState.commandSeedMetadata.sourceUrl : "unavailable";

  if (activeContextIds.size === 0) {
    return `Active: none | built-in commands: 0 | source: ${source}`;
  }

  const selected = contexts.filter((context) => activeContextIds.has(context.id));
  const selectedLabels = selected.map((context) => context.label).join(" + ");
  const selectedShells = selected.map((context) => context.shell).join("+");
  return `Active: ${selectedLabels} | shells: ${selectedShells} | contexts: ${selected.length} | commands: ${appState.predeterminedSuggestions.length} | source: ${source}`;
}
