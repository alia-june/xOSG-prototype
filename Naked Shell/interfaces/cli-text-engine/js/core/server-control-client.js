const DEFAULT_CONTROL_ENDPOINT = "/__server__/command";
const DEFAULT_TIMEOUT_MS = 3000;

export class ServerControlClient {
  constructor(options = {}) {
    this.endpoint = options.endpoint || DEFAULT_CONTROL_ENDPOINT;
    this.timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  }

  async send(command, payload = {}) {
    const requestPayload = buildServerCommandPayload(command, payload);
    return this.sendRaw(requestPayload);
  }

  async sendRaw(requestPayload) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await window.fetch(this.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "X-CLI-Control": "1"
        },
        body: JSON.stringify(requestPayload),
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal
      });

      const text = await response.text();
      const parsed = parseJsonResponse(text);

      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          error: parsed && parsed.error ? parsed.error : `HTTP ${response.status}`,
          response: parsed
        };
      }

      return {
        ok: Boolean(parsed && parsed.ok === true),
        status: response.status,
        response: parsed
      };
    } catch (error) {
      return {
        ok: false,
        status: 0,
        error: error && error.name === "AbortError" ? "request-timeout" : normalizeError(error),
        response: null
      };
    } finally {
      window.clearTimeout(timeoutId);
    }
  }
}

export function buildServerCommandPayload(command, payload = {}) {
  return {
    command: String(command || "status").trim().toLowerCase(),
    requestId: globalThis.crypto && typeof globalThis.crypto.randomUUID === "function" ? globalThis.crypto.randomUUID() : String(Date.now()),
    sentAt: new Date().toISOString(),
    payload: isPlainObject(payload) ? payload : {}
  };
}

function parseJsonResponse(text) {
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch (_error) {
    return {
      ok: false,
      error: "invalid-json-response",
      raw: text.slice(0, 2000)
    };
  }
}

function normalizeError(error) {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
