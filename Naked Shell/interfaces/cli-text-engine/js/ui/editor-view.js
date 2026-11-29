import { acceptActiveAutocompleteSuggestion, closeAutocomplete, moveAutocompleteSelection, positionAutocompletePopup, requestAutocompleteUpdate } from "./autocomplete-view.js";
import { insertNodeAtSelection, insertTextAtSelection } from "../core/selection.js";
import { applyCommandHistoryNavigation } from "../core/command-history.js";
import { ensurePromptLine, initializePromptLine, moveCaretToPromptEnd } from "../core/prompt-line.js";
import { insertPlainTextFromClipboard, validateImageFile } from "../core/security.js";

export function bindEditorEvents(context) {
  const { elements } = context;

  initializePromptLine(elements.editor, elements.promptMarker);

  elements.editor.addEventListener("input", () => {
    context.markTextDirty();
    closeAutocomplete(context);
    context.schedulePromptMarkerUpdate();
    context.scheduleDiagnostics("editor-input");
    context.scheduleAutocompleteUpdate(false);
  });

  elements.editor.addEventListener("keydown", (event) => handleEditorKeyDown(context, event));
  elements.editor.addEventListener("compositionstart", () => { context.appState.composing = true; closeAutocomplete(context); });
  elements.editor.addEventListener("compositionend", () => { context.appState.composing = false; context.markTextDirty(); context.scheduleAutocompleteUpdate(false); context.scheduleDiagnostics("composition-end"); });
  elements.editor.addEventListener("blur", () => closeAutocomplete(context));
  elements.editor.addEventListener("click", () => {
    context.schedulePromptMarkerUpdate();
    context.scheduleAutocompleteUpdate(false);
  });
  elements.editor.addEventListener("paste", (event) => handlePaste(context, event));
  elements.editor.addEventListener("drop", (event) => handleDrop(context, event));
  elements.editor.addEventListener("dragover", (event) => event.preventDefault());
  document.addEventListener("selectionchange", () => handleSelectionChange(context));
  window.addEventListener("resize", () => {
    context.schedulePromptMarkerUpdate();
    positionAutocompletePopup(context);
  });
  elements.editorScrollHost.addEventListener("scroll", () => {
    context.schedulePromptMarkerUpdate();
    positionAutocompletePopup(context);
  });
}

export function insertImageFile(context, file) {
  const { elements, appState, debuggerEngine, updateAllDiagnostics } = context;
  const validation = validateImageFile(file, appState);

  if (!validation.ok) {
    debuggerEngine.log("warn", "Rejected image insert.", validation);
    return;
  }

  const reader = new FileReader();

  reader.onload = () => {
    if (appState.activePane !== "main" || !elements.editor.contains(document.activeElement)) {
      debuggerEngine.log("warn", "Image insertion cancelled because editor focus changed.");
      return;
    }
    const image = document.createElement("img");
    image.className = "editor-image";
    image.src = reader.result;
    image.alt = file.name || "Embedded image";
    image.dataset.objectType = "image";
    image.dataset.fileName = file.name || "embedded-image";
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("load", () => context.schedulePromptMarkerUpdate(), { once: true });
    image.addEventListener("error", () => { image.remove(); context.markTextDirty(); context.schedulePromptMarkerUpdate(); context.scheduleDiagnostics("image-decode-failed"); }, { once: true });
    insertNodeAtSelection(elements.editor, image);
    context.markTextDirty();
    insertNodeAtSelection(elements.editor, document.createElement("br"));
    context.markTextDirty();
    context.schedulePromptMarkerUpdate();
    context.scheduleDiagnostics("image-inserted");
  };

  reader.onerror = () => {
    debuggerEngine.log("error", "Failed to read image file.", {
      name: file.name,
      type: file.type,
      size: file.size
    });
  };

  reader.readAsDataURL(file);
}

function handleEditorKeyDown(context, event) {
  const { appState, elements } = context;

  if (event.isComposing || appState.composing || event.keyCode === 229) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeAutocomplete(context);

    moveCaretToPromptEnd(elements.editor, { markerElement: elements.promptMarker });
    context.updatePromptMarkerNow();
    context.scheduleDiagnostics("escape-move-to-last-line-end");
    context.debuggerEngine.log("debug", "Escape moved caret to final editable line end.");
    return;
  }
  if (event.ctrlKey && !event.altKey && !event.metaKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    event.preventDefault();
    closeAutocomplete(context);
    const direction = event.key === "ArrowUp" ? "previous" : "next";
    const result = applyCommandHistoryNavigation(context, direction, { mode: "whole" });

    if (result.ok) {
      context.scheduleDiagnostics(`history-whole-${direction}-accepted`);
    }

    return;
  }

  if (event.altKey && !event.ctrlKey && !event.metaKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    event.preventDefault();
    closeAutocomplete(context);
    const direction = event.key === "ArrowUp" ? "previous" : "next";
    const result = applyCommandHistoryNavigation(context, direction, { mode: "matching" });

    if (result.ok) {
      context.scheduleDiagnostics(`history-matching-${direction}-accepted`);
    }

    return;
  }

  if (event.ctrlKey && event.code === "Space") {
    event.preventDefault();
    requestAutocompleteUpdate(context, true);
    return;
  }

  if (!appState.autocomplete.isOpen) {
    return;
  }

  if (event.key === "ArrowDown") {
    event.preventDefault();
    moveAutocompleteSelection(context, 1);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    moveAutocompleteSelection(context, -1);
  } else if (event.key === "Enter" || event.key === "Tab") {
    event.preventDefault();
    acceptActiveAutocompleteSuggestion(context);
  }
}

function handleEditorKeyUp(context, event) {
  const ignoredKeys = new Set([
    "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Enter", "Tab", "Escape", "Shift", "Control", "Alt", "Meta"
  ]);

  if (ignoredKeys.has(event.key)) {
    return;
  }

  context.schedulePromptMarkerUpdate();
  context.scheduleAutocompleteUpdate(false);
}

function handleSelectionChange(context) {
  const { elements, appState } = context;
  const selection = window.getSelection();

  if (!selection || selection.rangeCount === 0) {
    return;
  }

  const anchorNode = selection.anchorNode;
  const focusNode = selection.focusNode;
  const selectionTouchesEditor = (anchorNode && elements.editor.contains(anchorNode))
    || (focusNode && elements.editor.contains(focusNode));

  if (document.activeElement !== elements.editor && !selectionTouchesEditor) {
    return;
  }

  const selectionSignature = buildSelectionSignature(selection, elements.editor);

  if (appState.lastSelectionSignature === selectionSignature) {
    return;
  }

  appState.lastSelectionSignature = selectionSignature;
  context.schedulePromptMarkerUpdate();

  if (appState.autocomplete.isOpen) {
    const r = selection.getRangeAt(0);
    const saved = appState.autocomplete.replacementRange;
    if (!selection.isCollapsed || !saved || r.endContainer !== saved.endContainer || r.endOffset !== saved.endOffset) closeAutocomplete(context);
  }
}

function handlePaste(context, event) {
  const { debuggerEngine, elements } = context;
  const items = event.clipboardData ? Array.from(event.clipboardData.items) : [];
  const imageItem = items.find((item) => item.type.startsWith("image/"));

  if (imageItem) {
    event.preventDefault();
    const file = imageItem.getAsFile();
    insertImageFile(context, file);
    debuggerEngine.log("info", "Image pasted into editor.", { type: file ? file.type : "unknown" });
    return;
  }

  if (insertPlainTextFromClipboard(event, (text) => insertTextAtSelection(elements.editor, text))) {
    context.markTextDirty();
    context.schedulePromptMarkerUpdate();
    context.scheduleDiagnostics("plain-text-paste");
    debuggerEngine.log("debug", "Plain-text clipboard paste accepted.");
    return;
  }

  event.preventDefault();
  debuggerEngine.log("warn", "Clipboard paste blocked because no safe text or image payload was available.");
}

function handleDrop(context, event) {
  const files = event.dataTransfer ? Array.from(event.dataTransfer.files) : [];
  const imageFiles = files.filter((file) => file.type.startsWith("image/"));

  event.preventDefault();

  if (imageFiles.length === 0) {
    context.debuggerEngine.log("warn", "Drop rejected because no supported images were present.", { fileCount: files.length });
    return;
  }

  context.elements.editor.focus();
  ensurePromptLine(context.elements.editor, context.elements.promptMarker);

  for (const imageFile of imageFiles) {
    insertImageFile(context, imageFile);
  }

  context.syncTextBuffer("image-drop");
  context.schedulePromptMarkerUpdate();
  context.debuggerEngine.log("info", "Image files dropped into editor.", { count: imageFiles.length });
}

function buildSelectionSignature(selection, editor) {
  if (!selection || selection.rangeCount === 0) {
    return "none";
  }

  const range = selection.getRangeAt(0);
  return [
    getNodePath(editor, range.startContainer),
    range.startOffset,
    getNodePath(editor, range.endContainer),
    range.endOffset,
    selection.isCollapsed ? "collapsed" : "range"
  ].join("|");
}

function getNodePath(root, node) {
  const path = [];
  let current = node;

  while (current && current !== root) {
    const parent = current.parentNode;

    if (!parent) {
      break;
    }

    path.push(Array.prototype.indexOf.call(parent.childNodes, current));
    current = parent;
  }

  return path.reverse().join(".");
}
