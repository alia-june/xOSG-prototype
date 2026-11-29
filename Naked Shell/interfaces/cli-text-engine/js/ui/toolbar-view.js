import { insertImageFile } from "./editor-view.js";
import { buildSafeCardNode, buildSafeTokenNode, normalizePromptText, validateUrlForLink } from "../core/security.js";
import { insertNodeAtSelection, insertTextAtSelection } from "../core/selection.js";

export function bindToolbarEvents(context) {
  const { elements, debuggerEngine } = context;
  const commandButtons = Array.from(document.querySelectorAll("[data-command]"));

  if (commandButtons.length === 0) {
    debuggerEngine.log("debug", "Toolbar command binding skipped; clean UI has no editing command buttons.");
  }

  commandButtons.forEach((button) => {
    button.addEventListener("click", () => {
      executeEditorCommand(context, button.dataset.command);
    });
  });

  if (elements.blockFormat) {
    elements.blockFormat.addEventListener("change", () => {
      executeEditorCommand(context, "formatBlock", elements.blockFormat.value);
    });
  }

  if (elements.insertLinkButton) {
    elements.insertLinkButton.addEventListener("click", () => insertLink(context));
  }

  if (elements.insertImageButton && elements.imageInput) {
    elements.insertImageButton.addEventListener("click", () => elements.imageInput.click());
  }

  if (elements.imageInput) {
    elements.imageInput.addEventListener("change", () => handleImageInputChange(context));
  }

  if (elements.insertTokenButton) {
    elements.insertTokenButton.addEventListener("click", () => insertTokenObject(context));
  }

  if (elements.insertCardButton) {
    elements.insertCardButton.addEventListener("click", () => insertCardObject(context));
  }

  if (elements.clearButton) {
    elements.clearButton.addEventListener("click", () => clearEditor(context));
  }
}

function executeEditorCommand(context, command, value = null) {
  const { elements, appState, debuggerEngine, updateAllDiagnostics } = context;

  if (command === "formatBlock") {
    if (!appState.allowedBlockFormats.includes(value)) {
      debuggerEngine.log("warn", "Rejected unsupported block format.", { value });
      return;
    }
  } else if (!appState.allowedEditorCommands.includes(command)) {
    debuggerEngine.log("warn", "Rejected unsupported editor command.", { command });
    return;
  }

  elements.editor.focus();
  document.execCommand(command, false, value);
  updateAllDiagnostics(`command:${command}`);
  debuggerEngine.log("debug", "Editor command executed.", { command, value });
}

function insertLink(context) {
  const { elements, appState, debuggerEngine, updateAllDiagnostics } = context;
  const rawUrl = window.prompt("Enter URL:");
  const validation = validateUrlForLink(rawUrl, appState.allowedUrlProtocols);

  if (!validation.ok) {
    debuggerEngine.log("warn", "Rejected link insertion.", validation);
    return;
  }

  elements.editor.focus();
  document.execCommand("createLink", false, validation.url);
  updateAllDiagnostics("link-inserted");
  debuggerEngine.log("debug", "Link inserted.", { url: validation.url });
}

function handleImageInputChange(context) {
  const { elements } = context;

  if (!elements.imageInput) {
    return;
  }

  const file = elements.imageInput.files && elements.imageInput.files[0];

  if (file) {
    insertImageFile(context, file);
  }

  elements.imageInput.value = "";
}

function insertTokenObject(context) {
  const { elements, appState, debuggerEngine, updateAllDiagnostics } = context;
  const label = normalizePromptText(
    window.prompt("Token label:", "OBJECT_TOKEN"),
    appState.maximumTokenLabelLength,
    "OBJECT_TOKEN"
  );

  if (!label) {
    return;
  }

  const token = buildSafeTokenNode(label);
  insertNodeAtSelection(elements.editor, token);
  insertTextAtSelection(elements.editor, " ");
  updateAllDiagnostics("token-object-inserted");
  debuggerEngine.log("debug", "Token object inserted.", { label });
}

function insertCardObject(context) {
  const { elements, debuggerEngine, updateAllDiagnostics } = context;
  const card = buildSafeCardNode();
  insertNodeAtSelection(elements.editor, card);
  insertNodeAtSelection(elements.editor, document.createElement("br"));
  updateAllDiagnostics("card-object-inserted");
  debuggerEngine.log("debug", "Card object inserted.");
}

function clearEditor(context) {
  const { elements, debuggerEngine, updateAllDiagnostics, closeAutocomplete } = context;
  const confirmed = window.confirm("Clear the editor content?");

  if (!confirmed) {
    return;
  }

  elements.editor.replaceChildren();
  updateAllDiagnostics("editor-cleared");
  closeAutocomplete();
  debuggerEngine.log("warn", "Editor content cleared.");
}
