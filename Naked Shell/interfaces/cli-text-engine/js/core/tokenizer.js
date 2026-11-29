export class GenericTokenizer {
  constructor() {
    this.rules = [];
    this.version = 0;
    this.maximumTokens = 50000;
    this.maximumScanCharacters = 1000000;
  }

  registerRule(rule) {
    if (!rule || !rule.name || !(rule.pattern instanceof RegExp)) {
      throw new TypeError("Tokenizer rule requires a name and RegExp pattern.");
    }

    this.version++;
    this.rules.push({
      name: String(rule.name),
      category: String(rule.category || rule.name),
      pattern: ensureGlobalRegex(rule.pattern),
      normalizer: typeof rule.normalizer === "function" ? rule.normalizer : ((value) => value),
      includeInAutocomplete: Boolean(rule.includeInAutocomplete)
    });
  }

  tokenize(text) {
    const fullText = String(text || "");
    const offset = Math.max(0, fullText.length - this.maximumScanCharacters);
    const sourceText = fullText.slice(offset);
    const tokens = [];

    for (const rule of this.rules) {
      rule.pattern.lastIndex = 0;
      let match;

      while (tokens.length < this.maximumTokens && (match = rule.pattern.exec(sourceText)) !== null) {
        const raw = match[0];
        if (!raw.length) { rule.pattern.lastIndex = match.index + (sourceText.codePointAt(match.index) > 0xffff ? 2 : 1); continue; }
        const normalized = String(rule.normalizer(raw));

        tokens.push({
          raw,
          normalized,
          category: rule.category,
          start: offset + match.index,
          end: offset + match.index + raw.length,
          includeInAutocomplete: rule.includeInAutocomplete
        });

        if (match.index === rule.pattern.lastIndex) {
          rule.pattern.lastIndex += 1;
        }
      }
    }

    tokens.sort((left, right) => left.start - right.start || right.end - left.end);
    return tokens;
  }

  categorize(tokens) {
    const categories = new Map();

    for (const token of tokens) {
      if (!categories.has(token.category)) {
        categories.set(token.category, []);
      }

      categories.get(token.category).push(token);
    }

    return categories;
  }
}

export function configureDefaultTokenizerRules(tokenizer) {
  tokenizer.registerRule({
    name: "url",
    category: "URL",
    pattern: /https?:\/\/[^\s<>"]+/gi,
    normalizer: (value) => value.trim(),
    includeInAutocomplete: true
  });

  tokenizer.registerRule({
    name: "email",
    category: "Email",
    pattern: /(?<![A-Z0-9._%+-])[A-Z0-9._%+-]{1,64}@[A-Z0-9.-]{1,253}\.[A-Z]{2,63}\b/gi,
    normalizer: (value) => value.toLowerCase(),
    includeInAutocomplete: true
  });

  tokenizer.registerRule({
    name: "hashtag",
    category: "Hashtag",
    pattern: /#[\p{L}\p{N}_-]+/gu,
    normalizer: (value) => value,
    includeInAutocomplete: true
  });

  tokenizer.registerRule({
    name: "mention",
    category: "Mention",
    pattern: /@[\p{L}\p{N}_-]+/gu,
    normalizer: (value) => value,
    includeInAutocomplete: true
  });

  tokenizer.registerRule({
    name: "command",
    category: "Command",
    pattern: /\/[\p{L}\p{N}_-]+/gu,
    normalizer: (value) => value,
    includeInAutocomplete: true
  });

  tokenizer.registerRule({
    name: "word",
    category: "Word",
    pattern: /[\p{L}][\p{L}\p{M}\p{N}'_-]*/gu,
    normalizer: (value) => value.toLowerCase(),
    includeInAutocomplete: true
  });

  tokenizer.registerRule({
    name: "number",
    category: "Number",
    pattern: /\b\d+(?:\.\d+)?\b/g,
    normalizer: (value) => value,
    includeInAutocomplete: false
  });
}

export function ensureGlobalRegex(pattern) {
  const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
  return new RegExp(pattern.source, flags);
}
