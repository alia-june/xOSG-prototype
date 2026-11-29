import { projectEditorText } from "./text-buffer.js";
const LEGACY_PROMPT_LINE_ATTRIBUTE = "data-cli-prompt-line";
const PROMPT_MARKER_TEXT = ">";
const PROBE_ATTRIBUTE = "data-cli-caret-probe";
let isUpdatingPromptMarker = false;

/**
 * Initializes the external prompt marker system.
 *
 * The marker remains outside the editable article. It cannot be deleted and it
 * reports the visual row of the final editable line only while that line is in
 * view. Esc moves the caret to the real terminal caret position inside the last
 * editable text container instead of placing it after the editor's last block.
 */
export function initializePromptLine(editor, markerElement = null) {
  removeLegacyInlinePromptArtifacts(editor);
  moveCaretToPromptEnd(editor, { scrollIntoView: false, markerElement });
  updatePromptMarker(editor, markerElement);
}

/**
 * Compatibility boundary retained for the earlier inline prompt module.
 */
export function ensurePromptLine(editor, markerElement = null) {
  removeLegacyInlinePromptArtifacts(editor);
  updatePromptMarker(editor, markerElement);
  return null;
}

/**
 * Moves the caret to the end of the final editable line/document content.
 */
export function moveCaretToPromptEnd(editor, options = {}) {
  removeLegacyInlinePromptArtifacts(editor);

  const range = createRangeAtEditorEnd(editor);
  const selection = window.getSelection();

  selection.removeAllRanges();
  selection.addRange(range);
  editor.focus();

  if (options.scrollIntoView !== false) {
    scrollEditorEndIntoView(editor);
  }

  updatePromptMarker(editor, options.markerElement || null);
}

/**
 * Replaces the final editable line without adding or exposing an inline prompt.
 */
export function replaceTerminalLineText(editor, replacementText, options = {}) {
  removeLegacyInlinePromptArtifacts(editor);

  const safeReplacementText = String(replacementText ?? "").replace(/\r\n?/g, "\n");
  const { text, terminalStart } = projectEditorText(editor);
  const expected = text.slice(text.lastIndexOf("\n") + 1);
  const end = createRangeAtEditorEnd(editor);
  const range = document.createRange();
  range.setStart(terminalStart.node, terminalStart.offset);
  range.setEnd(end.startContainer, end.startOffset);
  if (range.toString().replace(/\r\n?/g, "\n") !== expected || range.cloneContents().querySelector('img, [contenteditable="false"]')) return false;
  range.deleteContents();
  if (safeReplacementText) range.insertNode(document.createTextNode(safeReplacementText));

  moveCaretToPromptEnd(editor, {
    markerElement: options.markerElement || null,
    scrollIntoView: options.scrollIntoView !== false
  });
  return true;
}

export function updatePromptMarker(editor, markerElement = null) {
  if (isUpdatingPromptMarker) {
    return;
  }

  isUpdatingPromptMarker = true;

  try {
    const marker = markerElement || document.getElementById("promptMarker");

    if (!marker) {
      return;
    }

    marker.textContent = PROMPT_MARKER_TEXT;
    marker.setAttribute("aria-hidden", "true");

    const scrollHost = editor.closest(".editor-scroll-host");
    if (!scrollHost) {
      hideMarker(marker);
      return;
    }

    const terminalLineRect = measureTerminalLineRect(editor);
    const hostRect = scrollHost.getBoundingClientRect();

    if (!terminalLineRect) {
      hideMarker(marker);
      return;
    }

    const computedEditorStyle = window.getComputedStyle(editor);
    const editorLineHeight = parseFloat(computedEditorStyle.lineHeight) || 24;
    const markerViewportRect = {
      top: terminalLineRect.top,
      bottom: terminalLineRect.top + editorLineHeight
    };

    if (!rectIntersectsVertically(markerViewportRect, hostRect)) {
      hideMarker(marker);
      return;
    }

    const markerTop = Math.max(0, scrollHost.scrollTop + markerViewportRect.top - hostRect.top);

    marker.hidden = false;
    marker.classList.remove("is-hidden");
    marker.style.top = `${markerTop}px`;
    marker.style.height = `${editorLineHeight}px`;
    marker.style.lineHeight = `${editorLineHeight}px`;
  } finally {
    isUpdatingPromptMarker = false;
  }
}

export function isPromptLineNode(node) {
  if (!node || node.nodeType !== Node.ELEMENT_NODE) {
    return false;
  }

  return node.hasAttribute(LEGACY_PROMPT_LINE_ATTRIBUTE);
}

export function isInsidePromptLine(node) {
  if (!node) {
    return false;
  }

  const parentElement = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  return Boolean(parentElement && parentElement.closest(`[${LEGACY_PROMPT_LINE_ATTRIBUTE}]`));
}

export function getPromptLinePlainText(editor) {
  removeLegacyInlinePromptArtifacts(editor);
  return PROMPT_MARKER_TEXT;
}

function hideMarker(marker) {
  marker.hidden = true;
  marker.classList.add("is-hidden");
}

function removeLegacyInlinePromptArtifacts(editor) {
  const legacyPromptLines = Array.from(editor.querySelectorAll(`[${LEGACY_PROMPT_LINE_ATTRIBUTE}]`));

  for (const legacyPromptLine of legacyPromptLines) {
    const fragment = document.createDocumentFragment();
    const legacyTextHost = legacyPromptLine.querySelector("[data-cli-prompt-text]");

    if (legacyTextHost) {
      while (legacyTextHost.firstChild) {
        fragment.appendChild(legacyTextHost.firstChild);
      }
    } else {
      for (const child of Array.from(legacyPromptLine.childNodes)) {
        if (child.nodeType === Node.ELEMENT_NODE && child.hasAttribute("data-cli-prompt-marker")) {
          continue;
        }

        fragment.appendChild(child);
      }
    }

    if (fragment.childNodes.length > 0) {
      const replacementLine = document.createElement("div");
      replacementLine.appendChild(fragment);
      legacyPromptLine.replaceWith(replacementLine);
    } else {
      legacyPromptLine.remove();
    }
  }
}

function createRangeAtEditorEnd(editor) {
  const terminalRange = createRangeAtTerminalDomEnd(editor);

  if (terminalRange) {
    return terminalRange;
  }

  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  return range;
}

/**
 * Builds a caret range from the terminal DOM structure, not from the last
 * non-empty text node. This matters for command-line editing because a final
 * blank line is a real terminal line even though it contains no text.
 */
function createRangeAtTerminalDomEnd(editor) {
  const terminalNode = findTerminalNode(editor);

  if (!terminalNode) {
    const range = document.createRange();
    range.setStart(editor, 0);
    range.collapse(true);
    return range;
  }

  return createRangeAtNodeTerminalPosition(editor, terminalNode);
}

function createRangeAtNodeTerminalPosition(editor, node) {
  const range = document.createRange();

  if (node.nodeType === Node.TEXT_NODE) {
    range.setStart(node, node.textContent.length);
    range.collapse(true);
    return range;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    range.selectNodeContents(editor);
    range.collapse(false);
    return range;
  }

  if (node === editor) {
    range.selectNodeContents(editor);
    range.collapse(false);
    return range;
  }

  if (isLineBreakElement(node)) {
    range.setStartBefore(node);
    range.collapse(true);
    return range;
  }

  if (isAtomicCaretElement(node)) {
    range.setStartAfter(node);
    range.collapse(true);
    return range;
  }

  if (isEffectivelyEmptyLineElement(node)) {
    range.selectNodeContents(node);
    range.collapse(true);
    return range;
  }

  const childTerminalNode = findTerminalNode(node);

  if (childTerminalNode && childTerminalNode !== node) {
    return createRangeAtNodeTerminalPosition(editor, childTerminalNode);
  }

  range.selectNodeContents(node);
  range.collapse(false);
  return range;
}

function findTerminalNode(container) {
  for (let index = container.childNodes.length - 1; index >= 0; index -= 1) {
    const child = container.childNodes[index];

    if (shouldIgnoreTerminalNode(child)) {
      continue;
    }

    if (child.nodeType === Node.TEXT_NODE) {
      if (child.textContent.length > 0) {
        return child;
      }

      continue;
    }

    if (child.nodeType !== Node.ELEMENT_NODE) {
      continue;
    }

    if (isLineBreakElement(child) || isAtomicCaretElement(child) || isEffectivelyEmptyLineElement(child)) {
      return child;
    }

    const nestedTerminalNode = findTerminalNode(child);

    if (nestedTerminalNode) {
      return nestedTerminalNode;
    }

    return child;
  }

  return null;
}

function shouldIgnoreTerminalNode(node) {
  if (!node || node.nodeType === Node.COMMENT_NODE) {
    return true;
  }

  if (node.nodeType === Node.TEXT_NODE) {
    return isProbeTextNode(node);
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return false;
  }

  const tagName = node.tagName.toUpperCase();

  return node.hasAttribute(PROBE_ATTRIBUTE)
    || node.hasAttribute(LEGACY_PROMPT_LINE_ATTRIBUTE)
    || node.hidden
    || tagName === "SCRIPT"
    || tagName === "STYLE"
    || tagName === "TEMPLATE";
}

function isLineBreakElement(node) {
  return Boolean(node && node.nodeType === Node.ELEMENT_NODE && node.tagName.toUpperCase() === "BR");
}

function isAtomicCaretElement(node) {
  if (!node || node.nodeType !== Node.ELEMENT_NODE) {
    return false;
  }

  const tagName = node.tagName.toUpperCase();

  return tagName === "IMG"
    || tagName === "HR"
    || node.contentEditable === "false";
}

function isEffectivelyEmptyLineElement(element) {
  if (!element || element.nodeType !== Node.ELEMENT_NODE || isAtomicCaretElement(element)) {
    return false;
  }

  if (isLineBreakElement(element)) {
    return true;
  }

  for (const child of Array.from(element.childNodes)) {
    if (shouldIgnoreTerminalNode(child)) {
      continue;
    }

    if (child.nodeType === Node.TEXT_NODE) {
      if (child.textContent.length > 0) {
        return false;
      }

      continue;
    }

    if (child.nodeType !== Node.ELEMENT_NODE) {
      continue;
    }

    if (isLineBreakElement(child)) {
      continue;
    }

    if (!isEffectivelyEmptyLineElement(child)) {
      return false;
    }
  }

  return true;
}

function findLastTextNode(editor) {
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (isProbeTextNode(node)) {
        return NodeFilter.FILTER_REJECT;
      }

      if (!node.textContent || node.textContent.length === 0) {
        return NodeFilter.FILTER_REJECT;
      }

      return NodeFilter.FILTER_ACCEPT;
    }
  });

  let lastTextNode = null;
  while (walker.nextNode()) {
    lastTextNode = walker.currentNode;
  }

  return lastTextNode;
}

function isProbeTextNode(node) {
  return Boolean(node.parentElement && node.parentElement.hasAttribute(PROBE_ATTRIBUTE));
}

function findLastCaretContainer(editor) {
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (node.hasAttribute(PROBE_ATTRIBUTE) || node.hasAttribute(LEGACY_PROMPT_LINE_ATTRIBUTE)) {
        return NodeFilter.FILTER_REJECT;
      }

      if (node === editor) {
        return NodeFilter.FILTER_SKIP;
      }

      return NodeFilter.FILTER_ACCEPT;
    }
  });

  let lastElement = null;
  while (walker.nextNode()) {
    lastElement = walker.currentNode;
  }

  return lastElement;
}

function measureTerminalLineRect(editor) {
  const terminalRange = createRangeAtEditorEnd(editor);
  const rect = terminalRange.getBoundingClientRect();
  if (rect.height > 0) return rect;
  // Empty block / BR caret: use its own line box before resorting to a probe.
  const node = terminalRange.startContainer;
  if (node.nodeType === Node.ELEMENT_NODE && node !== editor) {
    const box = node.getBoundingClientRect();
    if (box.height > 0 && isEffectivelyEmptyLineElement(node)) return box;
  }
  return measureWithTemporaryProbe(editor, terminalRange) || measureLastVisibleTextRect(editor) || measureEditorFirstLine(editor);
}

function measureWithTemporaryProbe(editor, range) {
  const selection = window.getSelection();
  const savedRanges = saveSelectionRanges(selection);
  const probe = document.createElement("span");

  probe.setAttribute(PROBE_ATTRIBUTE, "true");
  probe.textContent = "\u200b";
  probe.style.display = "inline-block";
  probe.style.width = "0";
  probe.style.minWidth = "0";
  probe.style.height = "1em";
  probe.style.overflow = "hidden";
  probe.style.pointerEvents = "none";
  probe.style.verticalAlign = "baseline";

  let rect;
  try { range.insertNode(probe); rect = probe.getBoundingClientRect(); }
  finally { probe.remove(); restoreSelectionRanges(selection, savedRanges); }

  if (rect && (rect.width > 0 || rect.height > 0)) {
    return rect;
  }

  return null;
}

function measureLastVisibleTextRect(editor) {
  const lastTextNode = findLastTextNode(editor);

  if (!lastTextNode) {
    return null;
  }

  const range = document.createRange();
  range.setStart(lastTextNode, Math.max(0, lastTextNode.textContent.length - 1));
  range.setEnd(lastTextNode, lastTextNode.textContent.length);
  const rects = Array.from(range.getClientRects());
  return rects.length > 0 ? rects[rects.length - 1] : range.getBoundingClientRect();
}

function measureEditorFirstLine(editor) {
  const editorRect = editor.getBoundingClientRect();
  const computedEditorStyle = window.getComputedStyle(editor);
  const paddingTop = parseFloat(computedEditorStyle.paddingTop) || 0;
  const lineHeight = parseFloat(computedEditorStyle.lineHeight) || 24;

  return {
    top: editorRect.top + paddingTop,
    bottom: editorRect.top + paddingTop + lineHeight,
    left: editorRect.left,
    right: editorRect.right,
    width: editorRect.width,
    height: lineHeight
  };
}

function scrollEditorEndIntoView(editor) {
  const scrollHost = editor.closest(".editor-scroll-host");
  if (!scrollHost) {
    return;
  }

  const editorEndRect = measureTerminalLineRect(editor);
  const hostRect = scrollHost.getBoundingClientRect();

  if (!editorEndRect) {
    return;
  }

  if (editorEndRect.bottom > hostRect.bottom) {
    scrollHost.scrollTop += editorEndRect.bottom - hostRect.bottom + 16;
  } else if (editorEndRect.top < hostRect.top) {
    scrollHost.scrollTop -= hostRect.top - editorEndRect.top + 16;
  }
}

function rectIntersectsVertically(rect, containerRect) {
  return rect.bottom >= containerRect.top && rect.top <= containerRect.bottom;
}

function saveSelectionRanges(selection) {
  if (!selection) {
    return [];
  }

  const ranges = [];

  for (let index = 0; index < selection.rangeCount; index += 1) {
    ranges.push(selection.getRangeAt(index).cloneRange());
  }

  return ranges;
}

function restoreSelectionRanges(selection, ranges) {
  if (!selection || !ranges) {
    return;
  }

  selection.removeAllRanges();

  for (const range of ranges) {
    selection.addRange(range);
  }
}


