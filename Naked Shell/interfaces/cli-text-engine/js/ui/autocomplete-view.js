import { buildAutocompleteCandidates } from "../core/autocomplete-engine.js";
import { getCachedTokenDataForBuffer } from "../core/diagnostics.js";
import { getCaretWordContext, getCurrentSelectionRange, getRangeClientRect, replaceRangeText } from "../core/selection.js";

export function requestAutocompleteUpdate(context, forceOpen) {
  const { elements, appState, tokenizer, debuggerEngine } = context;
  if (appState.activePane !== "main" || !elements.editor.contains(document.activeElement) || appState.composing) { closeAutocomplete(context); return; }
  const caretContext = getCaretWordContext(elements.editor);

  if (!caretContext || (!forceOpen && caretContext.prefix.length < appState.autocompleteMinimumPrefixLength)) {
    closeAutocomplete(context);
    return;
  }

  context.syncTextBuffer("autocomplete");
  const tokenData = getCachedTokenDataForBuffer(context.textBuffer, elements, tokenizer, appState);
  const candidates = buildAutocompleteCandidates({
    prefix: caretContext.prefix,
    text: tokenData.text,
    tokens: tokenData.tokens,
    tokenizer,
    predeterminedSuggestions: appState.predeterminedSuggestions,
    seedSourceLabel: appState.activeCommandContextShell || appState.activeCommandContextLabel || "seed",
    minimumWordLength: appState.minimumWordLength,
    maximumSuggestions: appState.maximumSuggestions
  });

  if (candidates.length === 0) {
    closeAutocomplete(context);
    return;
  }

  appState.autocomplete.isOpen = true;
  appState.autocomplete.activeIndex = 0;
  appState.autocomplete.candidates = candidates;
  appState.autocomplete.currentPrefix = caretContext.prefix;
  appState.autocomplete.replacementRange = caretContext.range;

  renderAutocompletePopup(context);
  positionAutocompletePopup(context);
  debuggerEngine.log("trace", "Autocomplete updated.", {
    prefix: caretContext.prefix,
    candidateCount: candidates.length
  });
}

export function renderAutocompletePopup(context) {
  const { elements, appState } = context;
  elements.autocompletePopup.innerHTML = "";

  appState.autocomplete.candidates.forEach((candidate, index) => {
    const row = document.createElement("div");
    row.className = `suggestion-row${index === appState.autocomplete.activeIndex ? " active" : ""}`;
    row.role = "option";
    row.dataset.index = String(index);

    const label = document.createElement("div");
    label.className = "suggestion-label";
    label.textContent = candidate.label;

    const meta = document.createElement("div");
    meta.className = "suggestion-meta";
    meta.textContent = candidate.source;

    row.append(label, meta);
    row.addEventListener("mousedown", (event) => {
      event.preventDefault();
      appState.autocomplete.activeIndex = index;
      acceptActiveAutocompleteSuggestion(context);
    });

    elements.autocompletePopup.appendChild(row);
  });

  elements.autocompletePopup.classList.add("visible");
}

export function positionAutocompletePopup(context) {
  const { elements, appState } = context;

  if (!appState.autocomplete.isOpen) {
    return;
  }

  const range = getCurrentSelectionRange();

  if (!range || !elements.editor.contains(range.startContainer) || !elements.editor.contains(range.endContainer)) {
    closeAutocomplete(context);
    return;
  }

  const caretRect = getRangeClientRect(range);
  const fallbackRect = elements.editor.getBoundingClientRect();
  const left = Math.min(
    Math.max((caretRect ? caretRect.left : fallbackRect.left) + 2, 8),
    Math.max(8, window.innerWidth - 310)
  );
  const top = Math.min(
    Math.max((caretRect ? caretRect.bottom : fallbackRect.top + 36) + 6, 8),
    Math.max(8, window.innerHeight - 290)
  );

  elements.autocompletePopup.style.left = `${left}px`;
  elements.autocompletePopup.style.top = `${top}px`;
}

export function moveAutocompleteSelection(context, delta) {
  const { appState } = context;
  const count = appState.autocomplete.candidates.length;

  if (count === 0) {
    return;
  }

  appState.autocomplete.activeIndex = (appState.autocomplete.activeIndex + delta + count) % count;
  renderAutocompletePopup(context);
  context.elements.autocompletePopup.children[appState.autocomplete.activeIndex]?.scrollIntoView({ block: "nearest" });
}

export function acceptActiveAutocompleteSuggestion(context) {
  const { elements, appState, debuggerEngine, updateAllDiagnostics } = context;
  const candidate = appState.autocomplete.candidates[appState.autocomplete.activeIndex];

  if (!candidate) {
    closeAutocomplete(context);
    return;
  }

  const current = getCaretWordContext(elements.editor);
  const saved = appState.autocomplete.replacementRange;
  if (!current || !saved || current.prefix !== appState.autocomplete.currentPrefix || current.range.compareBoundaryPoints(Range.START_TO_START, saved) !== 0 || current.range.compareBoundaryPoints(Range.END_TO_END, saved) !== 0) { closeAutocomplete(context); return; }
  if (!replaceRangeText(elements.editor, current.range, candidate.label)) { closeAutocomplete(context); return; }
  context.markTextDirty();
  context.syncTextBuffer("autocomplete-accepted");
  debuggerEngine.log("debug", "Autocomplete suggestion accepted.", {
    label: candidate.label,
    source: candidate.source
  });
  closeAutocomplete(context);
  context.schedulePromptMarkerUpdate();
  context.scheduleDiagnostics("autocomplete-accepted");
}

export function closeAutocomplete(context) {
  const { elements, appState } = context;
  context.cancelAutocompleteUpdate?.();
  appState.autocomplete.isOpen = false;
  appState.autocomplete.candidates = [];
  appState.autocomplete.activeIndex = 0;
  appState.autocomplete.currentPrefix = "";
  appState.autocomplete.replacementRange = null;
  elements.autocompletePopup.classList.remove("visible");
  elements.autocompletePopup.innerHTML = "";
}
