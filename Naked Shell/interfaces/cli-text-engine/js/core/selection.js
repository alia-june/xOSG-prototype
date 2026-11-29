const MAX_CARET_PREFIX_SCAN_CHARACTERS = 512;
const MAX_AUTOCOMPLETE_PREFIX_CHARACTERS = 128;
const PROBE_ATTRIBUTE = "data-cli-caret-probe";

export function getCurrentSelectionRange() {
  const selection = window.getSelection();

  if (!selection || selection.rangeCount === 0) {
    return null;
  }

  return selection.getRangeAt(0);
}

export function getRangeClientRect(range) {
  if (!range) {
    return null;
  }

  const rects = range.getClientRects();

  if (rects.length > 0) {
    return rects[0];
  }

  // Never split text nodes or restore selection during autocomplete measurement.
  const parent = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
  return parent?.getBoundingClientRect() || null;
}

export function insertTextAtSelection(editor, text) {
  const safeText = String(text ?? "").replace(/\r\n?/g, "\n");
  const selection = window.getSelection();

  if (!selection || selection.rangeCount === 0 || !editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) {
    editor.appendChild(document.createTextNode(safeText));
    editor.focus();
    return;
  }

  const range = selection.getRangeAt(0);
  range.deleteContents();
  const textNode = document.createTextNode(safeText);
  range.insertNode(textNode);
  range.setStartAfter(textNode);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  editor.focus();
}

export function insertNodeAtSelection(editor, node) {
  const selection = window.getSelection();

  if (!selection || selection.rangeCount === 0 || !editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) {
    editor.appendChild(node);
    editor.focus();
    return;
  }

  const range = selection.getRangeAt(0);
  range.deleteContents();
  range.insertNode(node);
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  editor.focus();
}

export function getCaretWordContext(editor) {
  const selection = window.getSelection();

  if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) {
    return null;
  }

  const range = selection.getRangeAt(0);

  if (!editor.contains(range.startContainer)) {
    return null;
  }

  if (range.startContainer.nodeType !== Node.TEXT_NODE) {
    return { prefix: "", range };
  }

  const textNode = range.startContainer;
  const caretOffset = range.startOffset;
  const scanStartOffset = Math.max(0, caretOffset - MAX_CARET_PREFIX_SCAN_CHARACTERS);
  const leftText = textNode.textContent.slice(scanStartOffset, caretOffset);
  const match = leftText.match(/[\p{L}\p{N}_#@/.-]+$/u);
  const rawPrefix = match ? match[0] : "";
  if (rawPrefix.length > MAX_AUTOCOMPLETE_PREFIX_CHARACTERS) return null;
  const prefix = rawPrefix;
  const replacementRange = document.createRange();
  replacementRange.setStart(textNode, caretOffset - prefix.length);
  replacementRange.setEnd(textNode, caretOffset);

  return {
    prefix,
    range: replacementRange
  };
}

export function replaceRangeText(editor, replacementRange, replacementText) {
  const safeReplacementText = String(replacementText ?? "").replace(/\r\n?/g, "\n");

  if (!replacementRange || !editor.contains(replacementRange.startContainer) || !editor.contains(replacementRange.endContainer)) return false;

  const selection = window.getSelection();
  replacementRange.deleteContents();
  const textNode = document.createTextNode(safeReplacementText);
  replacementRange.insertNode(textNode);
  replacementRange.setStartAfter(textNode);
  replacementRange.collapse(true);
  selection.removeAllRanges();
  selection.addRange(replacementRange);
  editor.focus();
  return true;
}
