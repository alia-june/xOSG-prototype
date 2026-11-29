export function collectDiagnosticsSnapshot(reason, elements, tokenizer, appState, options = {}) {
  const includeCategories = Boolean(options.includeCategories);
  const includeHtmlSize = Boolean(options.includeHtmlSize);
  const textBuffer = options.textBuffer || null;
  const tokenData = getCachedTokenData(textBuffer, elements, tokenizer, appState);
  const text = tokenData.text;
  const objectCounts = getEditorObjectCounts(elements.editor);
  const bufferSnapshot = textBuffer ? textBuffer.getSnapshot() : null;
  const metrics = {
    characters: text.length,
    bufferedCharacters: bufferSnapshot ? bufferSnapshot.bufferedCharacters : text.length,
    sourceCharacters: bufferSnapshot ? bufferSnapshot.sourceCharacters : text.length,
    bufferVersion: bufferSnapshot ? bufferSnapshot.version : null,
    bufferLines: bufferSnapshot ? bufferSnapshot.lineCount : countLogicalLines(text),
    bufferTruncated: bufferSnapshot ? bufferSnapshot.isTruncated : false,
    tokenScanPartial: text.length > tokenizer.maximumScanCharacters || tokenData.tokens.length >= tokenizer.maximumTokens,
    words: countCategory(tokenData.categories, "Word"),
    urls: countCategory(tokenData.categories, "URL"),
    emails: countCategory(tokenData.categories, "Email"),
    hashtags: countCategory(tokenData.categories, "Hashtag"),
    mentions: countCategory(tokenData.categories, "Mention"),
    commands: countCategory(tokenData.categories, "Command"),
    numbers: countCategory(tokenData.categories, "Number"),
    images: objectCounts.images,
    tokenObjects: objectCounts.tokens,
    cards: objectCounts.cards,
    htmlBytesApprox: includeHtmlSize ? new Blob([elements.editor.innerHTML]).size : null
  };

  const snapshot = {
    reason,
    capturedAt: new Date().toISOString(),
    metrics,
    textBuffer: bufferSnapshot,
    categories: includeCategories ? mapCategoriesForDisplay(tokenData.categories) : null,
    autocomplete: {
      isOpen: appState.autocomplete.isOpen,
      prefix: appState.autocomplete.currentPrefix,
      candidateCount: appState.autocomplete.candidates.length,
      contextId: appState.activeCommandContextId,
      contextIds: appState.activeCommandContextIds || [],
      contextLabel: appState.activeCommandContextLabel,
      contextShell: appState.activeCommandContextShell,
      seedCount: appState.predeterminedSuggestions.length
    }
  };

  appState.diagnosticsCache = snapshot;
  return snapshot;
}

export function getPlainEditorText(editor) {
  return editor ? editor.textContent || "" : "";
}

export function getCachedTokenDataForEditor(elements, tokenizer, appState) {
  const text = getPlainEditorText(elements.editor);
  return getOrCreateLegacyTokenData(text, tokenizer, appState);
}

export function getCachedTokenDataForBuffer(textBuffer, elements, tokenizer, appState) {
  if (textBuffer && typeof textBuffer.getTokenData === "function") {
    return textBuffer.getTokenData(tokenizer);
  }

  return getCachedTokenDataForEditor(elements, tokenizer, appState);
}

function getCachedTokenData(textBuffer, elements, tokenizer, appState) {
  return getCachedTokenDataForBuffer(textBuffer, elements, tokenizer, appState);
}

function getOrCreateLegacyTokenData(text, tokenizer, appState) {
  const cache = appState.tokenCache;

  if (cache && cache.text === text) {
    return cache;
  }

  const tokens = tokenizer.tokenize(text);
  const categories = tokenizer.categorize(tokens);
  const nextCache = { text, tokens, categories };
  appState.tokenCache = nextCache;
  return nextCache;
}

function getEditorObjectCounts(editor) {
  return {
    images: editor.querySelectorAll("img.editor-image").length,
    tokens: editor.querySelectorAll('[data-object-type="token"]').length,
    cards: editor.querySelectorAll('[data-object-type="card"]').length
  };
}

function mapCategoriesForDisplay(categories) {
  const output = Object.create(null);

  for (const [category, tokens] of categories.entries()) {
    const frequency = new Map();

    for (const token of tokens) {
      const key = token.normalized.length > 256 ? token.normalized.slice(0, 256) + "…" : token.normalized;
      frequency.set(key, (frequency.get(key) || 0) + 1);
    }

    output[category] = Array.from(frequency.entries())
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .slice(0, 40)
      .map(([value, count]) => ({ value, count }));
  }

  return output;
}

function countCategory(categories, categoryName) {
  return categories.has(categoryName) ? categories.get(categoryName).length : 0;
}

function countLogicalLines(text) {
  const sourceText = String(text || "");

  if (!sourceText) {
    return 1;
  }

  let lineCount = 1;

  for (let index = 0; index < sourceText.length; index += 1) {
    if (sourceText.charCodeAt(index) === 10) {
      lineCount += 1;
    }
  }

  return lineCount;
}
