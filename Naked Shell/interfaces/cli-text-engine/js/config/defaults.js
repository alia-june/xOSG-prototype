export const DEFAULT_APP_STATE = Object.freeze({
  activePane: "main",
  minimumWordLength: 1,
  maximumSuggestions: 16,
  maximumDebugEntries: 500,
  diagnosticsDebounceMs: 160,
  autocompleteDebounceMs: 70,
  maximumImageBytes: 10 * 1024 * 1024,
  autocompleteMinimumPrefixLength: 1,
  maximumTokenLabelLength: 80,
  maximumCommandSeeds: 500,
  maximumTextBufferCharacters: 50 * 1024 * 1024,
  maximumCommandHistoryEntries: 200,
  commandSeedSourceUrl: "./js/config/builtin-commands.json",
  preferredCommandContextId: "all-built-in-contexts",
  preferredCommandContextIds: Object.freeze([]),
  allowedImageMimeTypes: Object.freeze([
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp"
  ]),
  allowedUrlProtocols: Object.freeze([
    "http:",
    "https:",
    "mailto:",
    "tel:"
  ]),
  allowedEditorCommands: Object.freeze([]),
  allowedBlockFormats: Object.freeze([]),
  predeterminedSuggestions: Object.freeze([]),
  commandSeedContexts: Object.freeze([])
});

export function createInitialAppState() {
  return {
    activePane: DEFAULT_APP_STATE.activePane,
    minimumWordLength: DEFAULT_APP_STATE.minimumWordLength,
    maximumSuggestions: DEFAULT_APP_STATE.maximumSuggestions,
    maximumDebugEntries: DEFAULT_APP_STATE.maximumDebugEntries,
    diagnosticsDebounceMs: DEFAULT_APP_STATE.diagnosticsDebounceMs,
    autocompleteDebounceMs: DEFAULT_APP_STATE.autocompleteDebounceMs,
    diagnosticsCache: null,
    tokenCache: null,
    maximumImageBytes: DEFAULT_APP_STATE.maximumImageBytes,
    autocompleteMinimumPrefixLength: DEFAULT_APP_STATE.autocompleteMinimumPrefixLength,
    maximumTokenLabelLength: DEFAULT_APP_STATE.maximumTokenLabelLength,
    maximumCommandSeeds: DEFAULT_APP_STATE.maximumCommandSeeds,
    maximumTextBufferCharacters: DEFAULT_APP_STATE.maximumTextBufferCharacters,
    maximumCommandHistoryEntries: DEFAULT_APP_STATE.maximumCommandHistoryEntries,
    commandSeedSourceUrl: DEFAULT_APP_STATE.commandSeedSourceUrl,
    preferredCommandContextId: DEFAULT_APP_STATE.preferredCommandContextId,
    preferredCommandContextIds: [...DEFAULT_APP_STATE.preferredCommandContextIds],
    commandSeedMetadata: null,
    commandSeedLoadError: null,
    commandSeedContexts: [...DEFAULT_APP_STATE.commandSeedContexts],
    activeCommandContextId: DEFAULT_APP_STATE.preferredCommandContextId,
    activeCommandContextIds: [],
    activeCommandContextLabel: "No context loaded",
    activeCommandContextShell: "none",
    activeCommandContextSummary: null,
    allowedImageMimeTypes: [...DEFAULT_APP_STATE.allowedImageMimeTypes],
    allowedUrlProtocols: [...DEFAULT_APP_STATE.allowedUrlProtocols],
    allowedEditorCommands: [...DEFAULT_APP_STATE.allowedEditorCommands],
    allowedBlockFormats: [...DEFAULT_APP_STATE.allowedBlockFormats],
    predeterminedSuggestions: [...DEFAULT_APP_STATE.predeterminedSuggestions],
    autocomplete: {
      isOpen: false,
      activeIndex: 0,
      candidates: [],
      currentPrefix: "",
      replacementRange: null
    }
  };
}
