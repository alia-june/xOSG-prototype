const COMMAND_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/;
const CONTEXT_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/;
const MAX_COMMAND_SEED_COUNT = 500;

export const ALL_CONTEXT_ID = "all-built-in-contexts";
export const RUNTIME_CONTEXT_ID = "runtime-settings";
export const NONE_CONTEXT_ID = "none";

export async function loadCommandSeedsFromJson(resourceUrl, options = {}) {
  const maximumSeeds = clampSeedLimit(options.maximumSeeds, MAX_COMMAND_SEED_COUNT);
  const resolvedUrl = resolveSameOriginUrl(resourceUrl);
  const response = await fetch(resolvedUrl, {
    method: "GET",
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: {
      Accept: "application/json"
    }
  });

  if (!response.ok) {
    throw new Error(`Command seed JSON request failed with HTTP ${response.status}.`);
  }

  const raw = await response.text();
  if (raw.length > 1048576) throw new Error("Command seed JSON exceeds 1 Mi characters.");
  const document = JSON.parse(raw);
  return parseCommandSeedDocument(document, { maximumSeeds, sourceUrl: resolvedUrl.href });
}

export function parseCommandSeedDocument(document, options = {}) {
  const maximumSeeds = clampSeedLimit(options.maximumSeeds, MAX_COMMAND_SEED_COUNT);
  const sourceUrl = String(options.sourceUrl || "inline-json");

  if (!document || typeof document !== "object" || Array.isArray(document)) {
    throw new TypeError("Command seed document must be a JSON object.");
  }

  if (!Array.isArray(document.commandSets)) {
    throw new TypeError("Command seed document requires a commandSets array.");
  }

  const rejected = [];
  if (document.commandSets.length > 128) throw new RangeError("Too many command contexts.");
  const usedContextIds = new Set([ALL_CONTEXT_ID, RUNTIME_CONTEXT_ID, NONE_CONTEXT_ID]);
  const parsedContexts = [];
  const allCommandMap = new Map();

  for (let index = 0; index < document.commandSets.length; index += 1) {
    const commandSet = document.commandSets[index];
    const parsedContext = parseCommandSet(commandSet, rejected, maximumSeeds, usedContextIds, index);

    parsedContexts.push(parsedContext);

    for (const command of parsedContext.commands) {
      addDeduplicatedCommand(command, allCommandMap, maximumSeeds);

      if (allCommandMap.size >= maximumSeeds) {
        break;
      }
    }
  }

  const allCommands = Array.from(allCommandMap.values());
  const allContext = Object.freeze({
    id: ALL_CONTEXT_ID,
    label: "All built-in contexts",
    shell: "all",
    source: "virtual-all-contexts",
    commands: Object.freeze(allCommands),
    acceptedCommandCount: allCommands.length,
    rejectedCommandCount: rejected.length,
    isVirtual: true
  });
  const contexts = Object.freeze([allContext, ...parsedContexts]);

  return {
    commands: allCommands,
    contexts,
    metadata: Object.freeze({
      schemaVersion: document.schemaVersion || null,
      name: boundedString(document.name, "Built-in CLI command seeds", 120),
      description: boundedString(document.description, "", 500),
      sourceUrl,
      commandSetCount: document.commandSets.length,
      contextCount: contexts.length,
      acceptedCommandCount: allCommands.length,
      rejectedCommandCount: rejected.length,
      acceptedBySet: parsedContexts.map((context) => ({
        id: context.id,
        label: context.label,
        shell: context.shell,
        accepted: context.acceptedCommandCount
      })),
      rejected
    })
  };
}

export function sanitizeCommandSeedList(values, options = {}) {
  const maximumSeeds = clampSeedLimit(options.maximumSeeds, MAX_COMMAND_SEED_COUNT);
  const deduplicatedCommands = new Map();
  const rejected = [];

  for (const value of values || []) {
    addCommandName(value, deduplicatedCommands, rejected, {
      shell: "runtime",
      commandSetId: RUNTIME_CONTEXT_ID,
      maximumSeeds
    });

    if (deduplicatedCommands.size >= maximumSeeds) {
      break;
    }
  }

  return {
    commands: Array.from(deduplicatedCommands.values()),
    rejected
  };
}

export function applyCommandContext(appState, contextId) {
  const context = findCommandContext(appState.commandSeedContexts, contextId);

  if (!context) {
    throw new Error(`Unknown autocomplete context: ${contextId}`);
  }

  return applyCommandContextCombination(appState, [context.id]);
}

export function applyCommandContextCombination(appState, contextIds) {
  const contexts = Array.isArray(appState.commandSeedContexts) ? appState.commandSeedContexts : [];
  const requestedIds = Array.isArray(contextIds) ? contextIds.map((value) => String(value)) : [];
  const selectedContexts = [];
  const commandMap = new Map();

  for (const contextId of requestedIds) {
    const commandContext = findCommandContext(contexts, contextId);

    if (!commandContext || commandContext.isVirtual) {
      continue;
    }

    if (selectedContexts.some((context) => context.id === commandContext.id)) {
      continue;
    }

    selectedContexts.push(commandContext);

    for (const command of commandContext.commands) {
      addDeduplicatedCommand(command, commandMap, appState.maximumCommandSeeds || MAX_COMMAND_SEED_COUNT);
    }
  }

  const commands = Array.from(commandMap.values());
  const selectedIds = selectedContexts.map((context) => context.id);
  const selectedLabels = selectedContexts.map((context) => context.label);
  const selectedShells = selectedContexts.map((context) => context.shell);
  const summary = Object.freeze({
    id: selectedIds.length > 0 ? selectedIds.join("+") : NONE_CONTEXT_ID,
    ids: Object.freeze(selectedIds),
    label: selectedLabels.length > 0 ? selectedLabels.join(" + ") : "No built-in command contexts",
    shell: selectedShells.length > 0 ? selectedShells.join("+") : "none",
    commands: Object.freeze(commands),
    acceptedCommandCount: commands.length,
    selectedContextCount: selectedContexts.length,
    selectedContexts: Object.freeze(selectedContexts)
  });

  appState.activeCommandContextIds = selectedIds;
  appState.activeCommandContextId = summary.id;
  appState.activeCommandContextLabel = summary.label;
  appState.activeCommandContextShell = summary.shell;
  appState.activeCommandContextSummary = summary;
  appState.predeterminedSuggestions = commands;
  return summary;
}

export function getConcreteCommandContexts(contexts) {
  return (contexts || []).filter((context) => context && !context.isVirtual);
}

export function getConcreteCommandContextIds(contexts) {
  return getConcreteCommandContexts(contexts).map((context) => context.id);
}

export function findCommandContext(contexts, contextId) {
  const requestedId = String(contextId || "");
  return (contexts || []).find((context) => context.id === requestedId) || null;
}

export function createRuntimeCommandContext(commands, rejected = []) {
  const sanitized = sanitizeCommandSeedList(commands, { maximumSeeds: MAX_COMMAND_SEED_COUNT });
  const finalRejected = [...sanitized.rejected, ...rejected];

  return Object.freeze({
    id: RUNTIME_CONTEXT_ID,
    label: "Runtime settings override",
    shell: "runtime",
    source: "settings-pane",
    commands: Object.freeze(sanitized.commands),
    acceptedCommandCount: sanitized.commands.length,
    rejectedCommandCount: finalRejected.length,
    rejected: Object.freeze(finalRejected),
    isRuntime: true
  });
}

export function upsertCommandContext(contexts, nextContext) {
  const safeContexts = Array.isArray(contexts) ? contexts : [];
  const nextContexts = safeContexts.filter((context) => context.id !== nextContext.id);
  nextContexts.push(nextContext);
  return Object.freeze(nextContexts);
}

function parseCommandSet(commandSet, rejected, maximumSeeds, usedContextIds, index) {
  if (!commandSet || typeof commandSet !== "object" || Array.isArray(commandSet)) {
    rejected.push({ reason: "invalid-command-set", index });
    return buildEmptyContext(`invalid-context-${index + 1}`, "Invalid command set", "invalid", usedContextIds, rejected, index);
  }

  const fallbackId = `command-context-${index + 1}`;
  const commandSetId = sanitizeContextId(commandSet.id, fallbackId, usedContextIds, rejected, index);
  const label = boundedString(commandSet.label, commandSetId, 120);
  const shell = boundedString(commandSet.shell, "unknown", 64);
  const commandMap = new Map();
  const beforeRejectedCount = rejected.length;

  if (!Array.isArray(commandSet.commands)) {
    rejected.push({ reason: "command-set-missing-commands", commandSetId });
    return Object.freeze({
      id: commandSetId,
      label,
      shell,
      source: "json-command-set",
      commands: Object.freeze([]),
      acceptedCommandCount: 0,
      rejectedCommandCount: rejected.length - beforeRejectedCount,
      isVirtual: false
    });
  }

  for (const commandEntry of commandSet.commands) {
    if (typeof commandEntry === "string") {
      addCommandName(commandEntry, commandMap, rejected, { shell, commandSetId, maximumSeeds });
    } else if (commandEntry && typeof commandEntry === "object" && !Array.isArray(commandEntry)) {
      addCommandName(commandEntry.name, commandMap, rejected, { shell, commandSetId, maximumSeeds });

      if (Array.isArray(commandEntry.aliases)) {
        for (const alias of commandEntry.aliases) {
          addCommandName(alias, commandMap, rejected, { shell, commandSetId, maximumSeeds, isAlias: true });
        }
      }
    } else {
      rejected.push({ reason: "invalid-command-entry", shell, commandSetId });
    }

    if (commandMap.size >= maximumSeeds) {
      break;
    }
  }

  const commands = Array.from(commandMap.values());

  return Object.freeze({
    id: commandSetId,
    label,
    shell,
    source: "json-command-set",
    commands: Object.freeze(commands),
    acceptedCommandCount: commands.length,
    rejectedCommandCount: rejected.length - beforeRejectedCount,
    isVirtual: false
  });
}

function buildEmptyContext(baseId, label, shell, usedContextIds, rejected, index) {
  const id = sanitizeContextId(baseId, `invalid-context-${index + 1}`, usedContextIds, rejected, index);

  return Object.freeze({
    id,
    label,
    shell,
    source: "invalid-json-command-set",
    commands: Object.freeze([]),
    acceptedCommandCount: 0,
    rejectedCommandCount: 1,
    isVirtual: false
  });
}

function addCommandName(value, deduplicatedCommands, rejected, context) {
  if (deduplicatedCommands.size >= context.maximumSeeds) {
    return;
  }

  const commandName = boundedString(value, "", 80).trim();

  if (!COMMAND_NAME_PATTERN.test(commandName)) {
    rejected.push({
      reason: "invalid-command-name",
      value: String(value || "").slice(0, 100),
      shell: context.shell,
      commandSetId: context.commandSetId,
      isAlias: Boolean(context.isAlias)
    });
    return;
  }

  addDeduplicatedCommand(commandName, deduplicatedCommands, context.maximumSeeds);
}

function addDeduplicatedCommand(commandName, deduplicatedCommands, maximumSeeds) {
  if (deduplicatedCommands.size >= maximumSeeds) {
    return;
  }

  const key = commandName.toLowerCase();

  if (!deduplicatedCommands.has(key)) {
    deduplicatedCommands.set(key, commandName);
  }
}

function sanitizeContextId(value, fallback, usedContextIds, rejected, index) {
  const rawCandidate = boundedString(value, "", 80).trim();
  let candidate = rawCandidate;

  if (!CONTEXT_ID_PATTERN.test(candidate)) {
    rejected.push({
      reason: "invalid-command-context-id",
      value: rawCandidate.slice(0, 100),
      fallback,
      index
    });
    candidate = fallback;
  }

  let uniqueCandidate = candidate;
  let suffix = 2;

  while (usedContextIds.has(uniqueCandidate)) {
    const tail = `-${suffix}`;
    uniqueCandidate = candidate.slice(0, 64 - tail.length) + tail;
    suffix += 1;
  }

  usedContextIds.add(uniqueCandidate);
  return uniqueCandidate;
}

function resolveSameOriginUrl(resourceUrl) {
  const resolvedUrl = new URL(resourceUrl, window.location.href);

  if (resolvedUrl.origin !== window.location.origin) {
    throw new Error("Command seed JSON must be loaded from the same origin as the application.");
  }

  return resolvedUrl;
}

function boundedString(value, fallback, maximumLength) {
  const text = typeof value === "string" ? value : fallback;
  return text.slice(0, maximumLength);
}

function clampSeedLimit(value, fallback) {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(5000, Math.max(1, parsed));
}
