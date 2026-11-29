import { ServerControlClient, buildServerCommandPayload } from "../core/server-control-client.js";
import { setStatus } from "./status-view.js";

const STATUS_COMMAND = Object.freeze({ command: "status" });
const OPEN_COMMAND = Object.freeze({ command: "open" });
const SHUTDOWN_COMMAND = Object.freeze({ command: "shutdown" });

export function bindServerEvents(context) {
  const { appState, elements, debuggerEngine } = context;
  const client = new ServerControlClient({ endpoint: "/__server__/command", timeoutMs: 3500 });

  context.refreshServerStatus = (reason = "manual") => refreshServerStatus(context, client, reason);
  appState.serverControl = {
    lastStatus: null,
    lastError: null,
    lastResponse: null
  };

  elements.serverRefreshButton.addEventListener("click", () => refreshServerStatus(context, client, "refresh-button"));
  elements.serverOpenButton.addEventListener("click", () => sendSimpleServerCommand(context, client, "open"));
  elements.serverCopyUrlButton.addEventListener("click", () => copyServerUrl(context));
  elements.serverStopButton.addEventListener("click", () => requestServerShutdown(context, client));

  elements.serverSendJsonButton.addEventListener("click", () => sendJsonSurfaceCommand(context, client));
  elements.serverLoadStatusJsonButton.addEventListener("click", () => loadJsonCommand(elements, STATUS_COMMAND));
  elements.serverLoadOpenJsonButton.addEventListener("click", () => loadJsonCommand(elements, OPEN_COMMAND));
  elements.serverLoadShutdownJsonButton.addEventListener("click", () => loadJsonCommand(elements, SHUTDOWN_COMMAND));

  renderServerUnavailable(elements, "Server status has not been requested.");
  debuggerEngine.log("debug", "Server control events bound.");
}

async function refreshServerStatus(context, client, reason) {
  const { elements, appState, debuggerEngine } = context;
  setServerMessage(elements, "Requesting server status...");

  const result = await client.send("status", { reason });
  appState.serverControl.lastResponse = result.response;

  if (!result.ok) {
    appState.serverControl.lastError = result.error || "server-control-unavailable";
    renderServerUnavailable(elements, appState.serverControl.lastError);
    writeJsonResponse(elements, result.response || { ok: false, error: appState.serverControl.lastError, status: result.status });
    setStatus(elements, "Server control API unavailable.");
    debuggerEngine.log("warn", "Server status request failed.", { error: appState.serverControl.lastError, status: result.status });
    return result;
  }

  appState.serverControl.lastStatus = result.response;
  renderServerStatus(elements, result.response);
  writeJsonResponse(elements, result.response);
  setStatus(elements, "Server status refreshed.");
  debuggerEngine.log("info", "Server status refreshed.", summarizeServerResponse(result.response));
  return result;
}

async function sendSimpleServerCommand(context, client, command) {
  const { elements, appState, debuggerEngine } = context;
  setServerMessage(elements, `Sending server command: ${command}`);

  const result = await client.send(command);
  appState.serverControl.lastResponse = result.response;
  writeJsonResponse(elements, result.response || result);

  if (!result.ok) {
    setServerMessage(elements, `Command failed: ${result.error || "unknown-error"}`);
    debuggerEngine.log("warn", "Server command failed.", { command, error: result.error, status: result.status });
    return;
  }

  if (command === "open") {
    setServerMessage(elements, "Open viewer command sent.");
  }

  if (result.response && result.response.server) {
    renderServerStatus(elements, result.response);
  }

  debuggerEngine.log("info", "Server command completed.", { command, response: summarizeServerResponse(result.response) });
}

async function requestServerShutdown(context, client) {
  const { elements } = context;
  const confirmed = window.confirm("Stop the local Python server? This page will stop receiving files and API responses after shutdown.");

  if (!confirmed) {
    return;
  }

  setServerMessage(elements, "Sending shutdown request...");
  await sendSimpleServerCommand(context, client, "shutdown");
}

async function sendJsonSurfaceCommand(context, client) {
  const { elements, appState, debuggerEngine } = context;
  let payload;

  try {
    payload = JSON.parse(elements.serverJsonRequest.value || "{}");
  } catch (error) {
    const message = `Invalid request JSON: ${error instanceof Error ? error.message : String(error)}`;
    writeJsonResponse(elements, { ok: false, error: message });
    setServerMessage(elements, message);
    return;
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    const message = "Request JSON must be an object.";
    writeJsonResponse(elements, { ok: false, error: message });
    setServerMessage(elements, message);
    return;
  }

  if (typeof payload.command !== "string" || !payload.command.trim()) {
    setServerMessage(elements, "A command name is required.");
    return;
  }
  if (["shutdown", "stop"].includes(payload.command.trim().toLowerCase()) && !window.confirm("Stop the local Python server?")) return;

  setServerMessage(elements, `Sending JSON command: ${payload.command}`);
  const result = await client.sendRaw(payload);
  appState.serverControl.lastResponse = result.response;
  writeJsonResponse(elements, result.response || result);

  if (!result.ok) {
    setServerMessage(elements, `JSON command failed: ${result.error || "unknown-error"}`);
    debuggerEngine.log("warn", "JSON server command failed.", { error: result.error, status: result.status });
    return;
  }

  if (result.response && result.response.server) {
    renderServerStatus(elements, result.response);
  }

  setServerMessage(elements, `JSON command completed: ${payload.command}`);
  debuggerEngine.log("info", "JSON server command completed.", { command: payload.command });
}

async function copyServerUrl(context) {
  const { elements } = context;
  const url = elements.serverUrlValue.textContent.trim();

  if (!url || url === "Unknown" || url === "Unavailable") {
    setServerMessage(elements, "No server URL is available to copy.");
    return;
  }

  try {
    await navigator.clipboard.writeText(url);
    setServerMessage(elements, "Server URL copied to clipboard.");
  } catch (_error) {
    setServerMessage(elements, "Clipboard write failed. Select and copy the URL manually.");
  }
}

function loadJsonCommand(elements, commandTemplate) {
  const command = buildServerCommandPayload(commandTemplate.command);
  elements.serverJsonRequest.value = JSON.stringify(command, null, 2);
}

function renderServerStatus(elements, response) {
  const server = response && response.server ? response.server : {};
  setStatusValue(elements.serverConnectionState, "Online", "online");
  elements.serverUrlValue.textContent = server.url || "Unavailable";
  elements.serverRootValue.textContent = server.root || "Unavailable";
  elements.serverControlApiValue.textContent = server.controlApiEnabled === false ? "Disabled" : "Enabled";
  elements.serverRequestCountValue.textContent = String(server.requestCount ?? "0");
  elements.serverUptimeValue.textContent = formatUptime(server.uptimeSeconds);
  setServerMessage(elements, response.message || "Server control API is online.");
}

function renderServerUnavailable(elements, message) {
  setStatusValue(elements.serverConnectionState, "Unavailable", "offline");
  elements.serverUrlValue.textContent = "Unavailable";
  elements.serverRootValue.textContent = "Unavailable";
  elements.serverControlApiValue.textContent = "Unavailable";
  elements.serverRequestCountValue.textContent = "Unavailable";
  elements.serverUptimeValue.textContent = "Unavailable";
  setServerMessage(elements, message);
}

function setStatusValue(element, text, state) {
  element.textContent = text;
  element.classList.toggle("is-online", state === "online");
  element.classList.toggle("is-offline", state === "offline");
}

function setServerMessage(elements, message) {
  elements.serverControlMessage.textContent = message;
}

function writeJsonResponse(elements, value) {
  elements.serverJsonResponse.value = JSON.stringify(value, null, 2);
}

function formatUptime(value) {
  const seconds = Number(value);

  if (!Number.isFinite(seconds) || seconds < 0) {
    return "Unavailable";
  }

  if (seconds < 60) {
    return `${Math.floor(seconds)}s`;
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);

  if (minutes < 60) {
    return `${minutes}m ${remainingSeconds}s`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
}

function summarizeServerResponse(response) {
  if (!response || !response.server) {
    return { hasServerBlock: false };
  }

  return {
    ok: response.ok,
    command: response.command,
    url: response.server.url,
    controlApiEnabled: response.server.controlApiEnabled,
    requestCount: response.server.requestCount
  };
}
