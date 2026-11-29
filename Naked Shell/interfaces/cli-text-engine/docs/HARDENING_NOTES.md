# Hardening Notes

## Command seed loading and autocomplete contexts

The built-in autocomplete seed list is loaded from `js/config/builtin-commands.json`.

`js/core/command-seed-loader.js` validates and normalizes the JSON before commands enter runtime state. It now also creates selectable autocomplete contexts from the JSON `commandSets` array.

Controls applied:

- Same-origin URL resolution before fetch
- Bounded maximum seed count
- Required object document shape
- Required `commandSets` array
- Safe command context ID validation
- Duplicate context ID handling
- Bare command-name validation with no spaces, no shell metacharacters, no flags, and no pipelines
- Case-insensitive deduplication per context
- Generated all-context aggregate
- Rejection metadata for diagnostics

The runtime settings pane uses the same sanitizer when applying a manual runtime context override.

## UI command surface

The visible rich-text editing toolbar remains removed. `toolbar-view.js` is retained as a guarded compatibility module, but the default allowlists for editor commands and block formats are empty.

## Clipboard and drag/drop

HTML paste is not accepted as HTML. Plain text paste is inserted through DOM text nodes. Image paste/drop remains gated by MIME type and size checks.

## Debugger

The debugger remains out-of-band from editor content and uses a bounded ring buffer. Diagnostics now include the active autocomplete context ID, label, shell, and active seed count.

## Page-mode and prompt-marker correction pass

- Replaced sidebar layout behavior with full-page panel switching for Main, Setting, and Debug.
- Added explicit ARIA hidden-state updates during page switching.
- Preserved JSON-driven autocomplete context selection.
- Corrected external prompt marker measurement by using a temporary terminal probe and applying a one-line upward correction when the browser reports the range after the final block instead of on the final visual line.
- Preserved the non-editable marker design so Backspace/Delete cannot damage prompt state.
