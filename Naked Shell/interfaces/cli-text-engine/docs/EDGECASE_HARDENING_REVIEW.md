# Edgecase Hardening Review

## Scope inspected

The pass reviewed the modular browser-side project surface:

- `index.html`
- `css/light-ui.css`
- `js/app.js`
- `js/config/*`
- `js/core/*`
- `js/ui/*`
- `tools/start_local_server.py`

## Hardening changes applied

### Text buffer

- Increased the default background text-buffer ceiling to `50 * 1024 * 1024` characters.
- Removed line-array counting from buffer metrics. Logical line count now scans newline characters instead of using `split("\n")`, avoiding large transient arrays.
- Added terminal-line helpers:
  - `getTerminalLineInfo()`
  - `getTerminalLine()`
  - `getHistoryEntries()`
- Added reverse history scanning that does not require splitting the whole document into lines.
- Preserved support for a single logical line as large as the configured global buffer.
- Corrected extraction behavior so ordinary block-ending newlines do not create a phantom empty final command line, while real blank final lines remain represented.

### Command history

- Added `js/core/command-history.js`.
- Added `Ctrl+ArrowUp` and `Ctrl+ArrowDown` whole-history navigation.
- History navigation now scrolls through the full command history instead of prefix-matching the current terminal line.
- History entries are scanned from the background text buffer, not from the rendered surface.
- History ignores empty lines and collapses only sequential duplicate commands.
- Pressing `Ctrl+ArrowDown` can return to the current draft line after cycling upward.

### Selection and autocomplete edgecases

- Hardened caret-rectangle probing so temporary DOM probes restore the original selection.
- Bounded autocomplete prefix scanning near the caret to avoid scanning an entire very long text node.
- Normalized pasted/inserted text newlines from CRLF/CR to LF.

### Diagnostics

- Replaced diagnostic line counting via `split("\n")` with a streaming newline counter.
- Preserved debounced diagnostics and hidden-debug rendering avoidance from the prior performance pass.

## Validation performed

- JavaScript syntax checked with `node --check` for modified and existing modules.
- Python server launcher compiled with `/usr/bin/python3 -m py_compile`.
- Text-buffer helper functions were tested with large-line-safe terminal-line and history extraction paths.
