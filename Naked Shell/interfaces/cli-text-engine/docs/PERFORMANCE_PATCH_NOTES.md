# Performance Patch Notes

This pass separates high-frequency editor work from expensive diagnostics work.

## Changed update lanes

### Fast lane

Runs during typing, scrolling, resize, and selection movement:

- prompt marker scheduling through `requestAnimationFrame`
- autocomplete scheduling through a short debounce
- caret and popup positioning only when needed

### Slow lane

Runs after a debounce or when explicitly requested:

- full tokenization
- diagnostics snapshot creation
- object counting
- debug panel rendering
- HTML size estimation

## Specific hardening

- Added `js/core/scheduler.js`.
- Added debounced diagnostics control in `js/app.js`.
- Added animation-frame prompt marker scheduling in `js/app.js`.
- Prevented Debug panel rendering while the Debug page is hidden.
- Added cached token data in `js/core/diagnostics.js`.
- Reused cached token data for autocomplete candidate generation.
- Reduced `selectionchange` work by ignoring selections outside the editor.
- Kept server control, command-set switches, page-mode navigation, and external prompt marker behavior intact.
