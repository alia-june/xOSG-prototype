# Background Text Buffer

This build adds a pure text buffer that acts as the default surface for parsing, tokenization, diagnostics, and autocomplete.

## Purpose

The rendered `contenteditable` document remains the visual editing surface. It is no longer the primary surface for background text work.

The background buffer provides:

- a plain-text mirror of the editor content
- tokenizer/cache ownership
- autocomplete source text
- diagnostics text metrics
- a larger in-memory surface than the visible editor window

## Why this improves responsiveness

Before this change, background tasks repeatedly queried the rendered document using DOM text extraction paths. That caused parsing and diagnostics to remain coupled to layout and display state.

Now the fast path is:

```text
editor input
  -> mark background text buffer dirty
  -> synchronize on demand at the debounced analysis boundary
  -> parse/autocomplete/diagnostics use the buffer
  -> rendered document is used only for caret, marker, and visible editing
```

## Files added or changed

```text
js/core/text-buffer.js
js/core/diagnostics.js
js/ui/autocomplete-view.js
js/ui/editor-view.js
js/app.js
js/config/defaults.js
```

## Buffer limits

The default buffer cap is configured in `js/config/defaults.js`:

```js
maximumTextBufferCharacters: 50 * 1024 * 1024
```

If the source text exceeds that value, the buffer keeps the trailing text window and reports truncation through diagnostics. This prevents unbounded memory growth while still allowing a much larger parse surface than the visible editor viewport.

## Display separation

The buffer intentionally does not preserve presentation details such as font, color, object geometry, visual wrapping, or CSS layout. It is a text model for background work only.

The buffer is a UTF-16 string mirror, not a virtualized document or worker. It preserves logical line breaks and has no separate per-line limit. Token analysis independently scans at most the trailing 1,000,000 code units and retains at most 50,000 matches. When either analysis bound is reached, diagnostics mark counts as partial. The document itself is not shortened by these analysis bounds. Full DOM projection and line counting can still be costly for very large documents.
