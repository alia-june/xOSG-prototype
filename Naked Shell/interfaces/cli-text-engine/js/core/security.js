export function clampInteger(value, minimum, maximum, fallback) {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(maximum, Math.max(minimum, parsed));
}

export function normalizePromptText(value, maximumLength, fallback = "") {
  const text = String(value ?? fallback).trim();
  const normalized = text.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();

  if (normalized.length > maximumLength) {
    return normalized.slice(0, maximumLength);
  }

  return normalized;
}

export function validateUrlForLink(rawUrl, allowedProtocols) {
  const candidate = String(rawUrl || "").trim();

  if (!candidate) {
    return { ok: false, reason: "empty-url" };
  }

  try {
    const parsed = new URL(candidate, window.location.href);

    if (!allowedProtocols.includes(parsed.protocol)) {
      return { ok: false, reason: "disallowed-protocol", protocol: parsed.protocol };
    }

    return { ok: true, url: parsed.href };
  } catch (_error) {
    return { ok: false, reason: "invalid-url" };
  }
}

export function validateImageFile(file, options) {
  if (!file) {
    return { ok: false, reason: "missing-file" };
  }

  if (!options.allowedImageMimeTypes.includes(file.type)) {
    return { ok: false, reason: "disallowed-image-type", type: file.type || "unknown" };
  }

  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > options.maximumImageBytes) {
    return { ok: false, reason: "image-too-large", size: file.size, limit: options.maximumImageBytes };
  }

  return { ok: true };
}

export function buildSafeCardNode() {
  const card = document.createElement("section");
  card.className = "rich-card";
  card.contentEditable = "true";
  card.dataset.objectType = "card";

  const title = document.createElement("strong");
  title.textContent = "Advanced Object Card";

  const body = document.createElement("span");
  body.textContent = "Edit this embedded object body.";

  card.append(title, body);
  return card;
}

export function buildSafeTokenNode(label) {
  const token = document.createElement("span");
  token.className = "rich-object";
  token.contentEditable = "false";
  token.dataset.objectType = "token";
  token.textContent = label;
  return token;
}

export function insertPlainTextFromClipboard(event, insertTextAtSelection) {
  const text = event.clipboardData ? event.clipboardData.getData("text/plain") : "";

  if (text) {
    event.preventDefault();
    insertTextAtSelection(text);
    return true;
  }

  return false;
}
