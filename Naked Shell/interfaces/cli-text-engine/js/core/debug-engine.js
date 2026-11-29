import { RingBuffer } from "./ring-buffer.js";

const LEVEL_RANK = Object.freeze({
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
  off: 999
});

export class OutOfBandDebugger {
  constructor(options = {}) {
    this.level = options.level || "debug";
    this.buffer = new RingBuffer(options.bufferLimit || 400);
    this.snapshots = [];
    this.maximumSnapshots = 20;
    this.onLogChanged = null;
  }

  setLevel(level) {
    if (!Object.hasOwn(LEVEL_RANK, level)) {
      this.log("warn", "Rejected invalid debug level.", { level });
      return;
    }

    this.level = level;
    this.log("info", "Debugger level changed.", { level });
  }

  shouldLog(level) {
    return Object.hasOwn(LEVEL_RANK, level) && LEVEL_RANK[level] >= LEVEL_RANK[this.level];
  }

  log(level, message, data = {}) {
    if (!this.shouldLog(level)) {
      return;
    }

    this.buffer.push({
      timestamp: new Date().toISOString(),
      level,
      message: String(message),
      data: safeDebugData(data)
    });

    if (typeof this.onLogChanged === "function") {
      this.onLogChanged(this.buffer.toArray());
    }
  }

  snapshot(name, payload) {
    const snapshot = {
      timestamp: new Date().toISOString(),
      name: String(name),
      payload: safeDebugData(payload)
    };

    this.snapshots.push(snapshot);
    if (this.snapshots.length > this.maximumSnapshots) this.snapshots.shift();
    this.log("info", "Snapshot captured.", { name });
    return snapshot;
  }

  clear() {
    this.buffer.clear();
    this.snapshots.length = 0;

    if (typeof this.onLogChanged === "function") {
      this.onLogChanged(this.buffer.toArray());
    }
  }

  export() {
    return {
      level: this.level,
      exportedAt: new Date().toISOString(),
      log: this.buffer.toArray(),
      snapshots: this.snapshots.slice()
    };
  }
}

function safeDebugData(value) {
  try {
    const serialized = JSON.stringify(value, createCircularReplacer());
    return serialized.length <= 65536 ? JSON.parse(serialized) : { truncated: true, characters: serialized.length };
  } catch (_error) {
    return { unrenderable: String(value) };
  }
}

function createCircularReplacer() {
  const seen = new WeakSet();

  return (_key, value) => {
    if (typeof value === "object" && value !== null) {
      if (seen.has(value)) {
        return "[Circular]";
      }

      seen.add(value);
    }

    if (typeof value === "function") {
      return "[Function]";
    }

    if (typeof value === "string" && value.length > 4096) return value.slice(0, 4096) + "…";
    if (typeof Node !== "undefined" && value instanceof Node) {
      return `[DOM:${value.nodeName}]`;
    }

    return value;
  };
}
