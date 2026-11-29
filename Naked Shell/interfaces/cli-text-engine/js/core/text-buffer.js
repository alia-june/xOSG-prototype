const DEFAULT_MAX_BUFFER_CHARACTERS = 50_000_000;
const TEXT_NODE_TYPE = 3;
const ELEMENT_NODE_TYPE = 1;

const IGNORED_ELEMENT_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "TEMPLATE",
  "NOSCRIPT"
]);

const BLOCK_TEXT_BOUNDARY_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DD",
  "DETAILS",
  "DIALOG",
  "DIV",
  "DL",
  "DT",
  "FIELDSET",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "FORM",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "HR",
  "LI",
  "MAIN",
  "NAV",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "TABLE",
  "TBODY",
  "TD",
  "TFOOT",
  "TH",
  "THEAD",
  "TR",
  "UL"
]);

/**
 * Maintains a plain-text mirror of the editable document.
 *
 * The buffer is intentionally display-agnostic: parsing, autocomplete,
 * diagnostics, and command history read this model instead of repeatedly
 * interrogating the rendered document surface. It does not impose a per-line
 * limit; a single logical line may be as large as the global text buffer.
 */
export class EditorTextBuffer {
  constructor(options = {}) {
    this.maximumCharacters = normalizePositiveInteger(
      options.maximumCharacters,
      DEFAULT_MAX_BUFFER_CHARACTERS
    );
    this.text = "";
    this.version = 0;
    this.sourceCharacters = 0;
    this.bufferedCharacters = 0;
    this.lineCount = 1;
    this.isTruncated = false;
    this.truncatedLeadingCharacters = 0;
    this.updatedAt = null;
    this.lastReason = "not-initialized";
    this.tokenCache = null;
  }

  refreshFromEditor(editor, reason = "editor-sync") {
    return this.refreshText(extractEditorText(editor), reason);
  }

  refreshText(extractedText, reason = "text-sync") {
    extractedText = String(extractedText ?? "").replace(/\r\n?/g, "\n");
    const sourceCharacters = extractedText.length;
    const limitedText = this.limitText(extractedText);
    const changed = limitedText !== this.text || sourceCharacters !== this.sourceCharacters;

    this.text = limitedText;
    this.sourceCharacters = sourceCharacters;
    this.bufferedCharacters = limitedText.length;
    if (changed) this.lineCount = countLogicalLines(limitedText);
    this.isTruncated = sourceCharacters > limitedText.length;
    this.truncatedLeadingCharacters = Math.max(0, sourceCharacters - limitedText.length);
    this.leadingLinePartial = this.isTruncated && extractedText[this.truncatedLeadingCharacters - 1] !== "\n";
    this.updatedAt = new Date().toISOString();
    this.lastReason = String(reason || "editor-sync");

    if (changed) {
      this.version += 1;
      this.tokenCache = null;
    }

    return this.getSnapshot();
  }

  getText() {
    return this.text;
  }

  getSnapshot() {
    return {
      version: this.version,
      sourceCharacters: this.sourceCharacters,
      bufferedCharacters: this.bufferedCharacters,
      maximumCharacters: this.maximumCharacters,
      lineCount: this.lineCount,
      isTruncated: this.isTruncated,
      truncatedLeadingCharacters: this.truncatedLeadingCharacters,
      updatedAt: this.updatedAt,
      lastReason: this.lastReason
    };
  }

  getTokenData(tokenizer) {
    if (this.tokenCache && this.tokenCache.version === this.version && this.tokenCache.tokenizer === tokenizer && this.tokenCache.ruleVersion === tokenizer.version) {
      return this.tokenCache;
    }

    const tokens = tokenizer.tokenize(this.text);
    const categories = tokenizer.categorize(tokens);

    this.tokenCache = {
      version: this.version,
      tokenizer,
      ruleVersion: tokenizer.version,
      text: this.text,
      tokens,
      categories,
      buffer: this.getSnapshot()
    };

    return this.tokenCache;
  }

  getTerminalLineInfo() {
    return getLineInfoAtTextEnd(this.text);
  }

  getTerminalLine() {
    return this.getTerminalLineInfo().text;
  }

  getHistoryEntries(options = {}) {
    const limit = normalizePositiveInteger(options.limit, 100);
    const prefix = String(options.prefix || "");
    const caseSensitive = Boolean(options.caseSensitive);
    const collapseSequentialDuplicates = options.collapseSequentialDuplicates !== false;
    const prefixForCompare = caseSensitive ? prefix : prefix.toLowerCase();
    const entries = [];
    const terminalLine = this.getTerminalLineInfo();
    if (terminalLine.start === 0) return entries;
    let scanEnd = terminalLine.start - 1;
    let lastPhysicalCommand = null;
    while (scanEnd >= 0 && entries.length < limit) {
      const lineStart = findPreviousNewlineIndex(this.text, scanEnd) + 1;
      // A clipped leading line is not a complete historical command.
      if (lineStart === 0 && this.isTruncated && this.leadingLinePartial) break;
      const line = this.text.slice(lineStart, scanEnd);
      if (line.trim()) {
        const compare = caseSensitive ? line : line.toLowerCase();
        // Exact duplicate equality preserves case-sensitive shell arguments.
        const duplicate = collapseSequentialDuplicates && line === lastPhysicalCommand;
        if (!duplicate && compare.startsWith(prefixForCompare)) entries.push(line);
        lastPhysicalCommand = line;
      }
      if (lineStart === 0) break;
      scanEnd = lineStart - 1;
    }

    return entries;
  }

  limitText(text) {
    const sourceText = String(text || "");

    if (sourceText.length <= this.maximumCharacters) {
      return sourceText;
    }

    let start = sourceText.length - this.maximumCharacters;
    if (/[\uDC00-\uDFFF]/.test(sourceText[start]) && /[\uD800-\uDBFF]/.test(sourceText[start - 1])) start += 1;
    return sourceText.slice(start);
  }
}

export function createEditorTextBuffer(options = {}) {
  return new EditorTextBuffer(options);
}

// Project browser editing blocks and explicit breaks into logical text. A trailing
// BR in an editing container is the browser's caret placeholder, not an extra line.
export function projectEditorText(editor) {
  const chunks = [];
  let terminalStart = { node: editor, offset: 0 };
  let pendingBlock = false;
  let lineHasContent = false;
  let seen = false;
  const newline = (node, offset) => {
    chunks.push("\n"); terminalStart = { node, offset }; lineHasContent = false; seen = true;
  };
  const walk = (container) => {
    const children = Array.from(container.childNodes, (node, offset) => ({ node, offset })).filter(({node: n}) => n.nodeType === TEXT_NODE_TYPE ? Boolean(n.nodeValue) : n.nodeType === ELEMENT_NODE_TYPE && !shouldIgnoreElement(n, n.tagName.toUpperCase()));
    for (let i = 0; i < children.length; i++) {
      const { node, offset } = children[i];
      const tag = node.nodeType === ELEMENT_NODE_TYPE ? node.tagName.toUpperCase() : "";
      const block = BLOCK_TEXT_BOUNDARY_TAGS.has(tag);
      if (pendingBlock || (block && lineHasContent)) {
        newline(container, offset); pendingBlock = false;
      }
      if (block) {
        terminalStart = { node, offset: 0 };
        seen = true;
        walk(node);
        pendingBlock = true;
      } else if (tag === "BR") {
        if (i !== children.length - 1) newline(container, offset + 1);
        else if (!seen) terminalStart = { node: container, offset };
      } else if (tag === "IMG" || (tag && node.getAttribute("contenteditable") === "false")) {
        lineHasContent = true; seen = true;
      } else if (node.nodeType === TEXT_NODE_TYPE) {
        const raw = node.nodeValue;
        const normalized = raw.replace(/\r\n?/g, "\n");
        const lastBreak = Math.max(raw.lastIndexOf("\n"), raw.lastIndexOf("\r"));
        if (lastBreak >= 0) terminalStart = { node, offset: lastBreak + 1 };
        chunks.push(normalized);
        lineHasContent = lastBreak >= 0 ? lastBreak < raw.length - 1 : true;
        seen = true;
      } else walk(node);
    }
  };
  if (editor) walk(editor);
  return { text: chunks.join(""), terminalStart };
}

export function extractEditorText(editor) {
  return projectEditorText(editor).text;
}

export function countLogicalLines(text) {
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

export function getLineInfoAtTextEnd(text) {
  const sourceText = String(text || "");
  const end = sourceText.length;
  const previousNewlineIndex = findPreviousNewlineIndex(sourceText, end);
  const start = previousNewlineIndex + 1;

  return {
    start,
    end,
    text: sourceText.slice(start, end),
    isEmpty: start === end
  };
}

function shouldIgnoreElement(element, tagName) {
  return IGNORED_ELEMENT_TAGS.has(tagName)
    || element.hasAttribute("data-cli-caret-probe")
    || element.hasAttribute("data-cli-prompt-line")
    || element.id === "promptMarker" || element.hidden;
}

function findPreviousNewlineIndex(text, exclusiveEnd) {
  const boundedEnd = Math.min(Math.max(0, exclusiveEnd), text.length);

  for (let index = boundedEnd - 1; index >= 0; index -= 1) {
    if (text.charCodeAt(index) === 10) {
      return index;
    }
  }

  return -1;
}

function normalizePositiveInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}
