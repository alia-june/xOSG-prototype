export function renderStatus(elements, debuggerEngine, snapshot) {
  elements.statusMessage.textContent = `Last update: ${snapshot.reason}`;
  elements.wordCount.textContent = `Words: ${snapshot.metrics.words}${snapshot.metrics.tokenScanPartial ? " (partial)" : ""}`;
  elements.objectCount.textContent = `Objects: ${snapshot.metrics.images + snapshot.metrics.tokenObjects + snapshot.metrics.cards}`;
  elements.debugState.textContent = `Debug: ${debuggerEngine.level}`;
}

export function setStatus(elements, message) {
  elements.statusMessage.textContent = String(message);
}
