export function buildAutocompleteCandidates(options) {
  const {
    prefix,
    text,
    tokens: suppliedTokens,
    tokenizer,
    predeterminedSuggestions,
    seedSourceLabel,
    minimumWordLength,
    maximumSuggestions
  } = options;

  const normalizedPrefix = String(prefix || "").toLowerCase();
  const tokens = Array.isArray(suppliedTokens) ? suppliedTokens : tokenizer.tokenize(text);
  const scored = new Map();
  const seedSource = String(seedSourceLabel || "seed");

  for (const seed of predeterminedSuggestions) {
    addAutocompleteCandidate(scored, seed, seedSource, normalizedPrefix, 25);
  }

  for (const token of tokens) {
    if (!token.includeInAutocomplete) {
      continue;
    }

    if (token.category === "Word" && token.normalized.length < minimumWordLength) {
      continue;
    }

    addAutocompleteCandidate(scored, token.raw, token.category, normalizedPrefix, 10);
  }

  return Array.from(scored.values())
    .filter((candidate) => candidate.label.toLowerCase().startsWith(normalizedPrefix))
    .filter((candidate) => candidate.label.toLowerCase() !== normalizedPrefix)
    .sort((left, right) => right.score - left.score || left.label.localeCompare(right.label))
    .slice(0, maximumSuggestions);
}

function addAutocompleteCandidate(scored, label, source, normalizedPrefix, baseScore) {
  const cleanLabel = String(label || "").trim();

  if (!cleanLabel || cleanLabel.length > 256) {
    return;
  }

  const normalizedLabel = cleanLabel.toLowerCase();

  if (!normalizedLabel.startsWith(normalizedPrefix)) {
    return;
  }

  const existing = scored.get(normalizedLabel);
  const score = baseScore + Math.max(0, 30 - cleanLabel.length);

  if (!existing || score > existing.score) {
    scored.set(normalizedLabel, {
      label: cleanLabel,
      source,
      score
    });
  }
}
