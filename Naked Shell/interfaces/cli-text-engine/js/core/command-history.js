import { replaceTerminalLineText } from "./prompt-line.js";

const DEFAULT_HISTORY_MODE = "whole";
const MATCHING_HISTORY_MODE = "matching";

export class CommandHistoryNavigator {
  constructor(options = {}) {
    this.maximumEntries = normalizePositiveInteger(options.maximumEntries, 200);
    this.reset();
  }

  reset() {
    this.activeMode = null;
    this.modeStates = new Map();
    this.modeStates.set(DEFAULT_HISTORY_MODE, createModeState());
    this.modeStates.set(MATCHING_HISTORY_MODE, createModeState());
  }

  navigate({ direction, textBuffer, mode = DEFAULT_HISTORY_MODE }) {
    const normalizedMode = normalizeMode(mode);
    const state = this.getModeState(normalizedMode);
    const normalizedDirection = direction === "next" ? "next" : "previous";
    const terminalLine = textBuffer.getTerminalLine();
    const expectedTerminalLine = state.index === -1 ? state.draft : state.entries[state.index];
    const shouldReset = this.activeMode !== normalizedMode || state.bufferVersion !== textBuffer.version || terminalLine !== expectedTerminalLine;

    if (shouldReset) {
      const previous = this.activeMode && this.getModeState(this.activeMode);
      const draft = previous && previous.bufferVersion === textBuffer.version && previous.index >= 0 && previous.entries[previous.index] === terminalLine ? previous.draft : terminalLine;
      this.initializeModeState(state, normalizedMode, draft, textBuffer);
    }
    this.activeMode = normalizedMode;

    if (state.entries.length === 0) {
      return {
        ok: false,
        mode: normalizedMode,
        reason: "no-history-entry",
        replacement: terminalLine,
        draft: state.draft,
        prefix: state.prefix,
        index: state.index,
        count: 0
      };
    }

    if (normalizedDirection === "previous") {
      state.index = Math.min(state.index + 1, state.entries.length - 1);
    } else {
      state.index = Math.max(state.index - 1, -1);
    }

    const replacement = state.index === -1 ? state.draft : state.entries[state.index];

    return {
      ok: true,
      mode: normalizedMode,
      direction: normalizedDirection,
      replacement,
      draft: state.draft,
      prefix: state.prefix,
      index: state.index,
      count: state.entries.length
    };
  }

  acknowledgeNavigationApplied(mode, textBuffer) {
    const normalizedMode = normalizeMode(mode);
    const state = this.getModeState(normalizedMode);
    state.bufferVersion = textBuffer.version;
  }

  initializeModeState(state, mode, terminalLine, textBuffer) {
    const prefix = mode === MATCHING_HISTORY_MODE ? terminalLine : "";

    state.draft = terminalLine;
    state.prefix = prefix;
    state.entries = textBuffer.getHistoryEntries({
      limit: this.maximumEntries,
      prefix,
      caseSensitive: false,
      collapseSequentialDuplicates: true
    });
    state.index = -1;
    state.bufferVersion = textBuffer.version;
  }

  getModeState(mode) {
    const normalizedMode = normalizeMode(mode);

    if (!this.modeStates.has(normalizedMode)) {
      this.modeStates.set(normalizedMode, createModeState());
    }

    return this.modeStates.get(normalizedMode);
  }
}

export function createCommandHistoryNavigator(options = {}) {
  return new CommandHistoryNavigator(options);
}

export function applyCommandHistoryNavigation(context, direction, options = {}) {
  const { elements, textBuffer, commandHistory, debuggerEngine } = context;
  const mode = normalizeMode(options.mode || DEFAULT_HISTORY_MODE);

  context.syncTextBuffer(`history-${mode}-${direction}-before`);

  const result = commandHistory.navigate({ direction, textBuffer, mode });

  if (!result.ok) {
    debuggerEngine.log("debug", "Command history navigation had no entry.", { mode, reason: result.reason });
    return result;
  }

  const replaced = replaceTerminalLineText(elements.editor, result.replacement, {
    markerElement: elements.promptMarker,
    scrollIntoView: true
  });
  if (!replaced) { commandHistory.reset(); return { ok: false, reason: "unsafe-terminal-range" }; }
  context.markTextDirty?.();
  context.syncTextBuffer(`history-${mode}-${direction}-after`);
  commandHistory.acknowledgeNavigationApplied(mode, textBuffer);
  context.schedulePromptMarkerUpdate();
  context.scheduleDiagnostics(`history-${mode}-${direction}`);

  debuggerEngine.log("debug", "Command history navigation applied.", {
    mode,
    direction,
    index: result.index,
    count: result.count,
    draftLength: result.draft.length,
    prefixLength: result.prefix.length
  });

  return result;
}

function createModeState() {
  return {
    draft: "",
    prefix: "",
    entries: [],
    index: -1,
    bufferVersion: null
  };
}

function normalizeMode(mode) {
  return mode === MATCHING_HISTORY_MODE ? MATCHING_HISTORY_MODE : DEFAULT_HISTORY_MODE;
}

function normalizePositiveInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}
