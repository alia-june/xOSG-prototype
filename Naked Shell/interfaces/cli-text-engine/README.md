# CLI Text Engine — Context Switch Autocomplete

Standalone light UI CLI-oriented rich text editor.

## Current build changes

- Added a background text buffer for parsing, tokenization, autocomplete, and diagnostics so those tasks do not repeatedly read the rendered document surface.
- The external `>` marker is non-editable and aligned from the terminal caret range rather than from the editor root end.
- `Esc` moves the caret to the real terminal position at the end of the last editable text node, avoiding the extra line offset caused by root/block indexing differences.
- Autocomplete command contexts are loaded from `js/config/builtin-commands.json`.
- Settings now render one switch per JSON command set, allowing any combination of command sets, including none.
- Debug and Settings remain full-page views rather than sidebars.

## Run

Serve the folder with any static web server and open `index.html` through the printed loopback URL (normally `http://127.0.0.1:8000`). ES modules are used, so direct `file://` opening may be blocked by the browser.


## Server control

Run the included Python launcher to enable the web-page Server tab and JSON control API:

```bash
python tools/start_local_server.py
```

The Server tab sends JSON POST messages to `/__server__/command`. Supported commands are `status`, `open`, `shutdown`, and `echo`. See `docs/SERVER_CONTROL.md`.

## Background text buffer

Parsing/autocomplete now read from a display-agnostic text buffer. See `docs/BACKGROUND_TEXT_BUFFER.md`.

## Command history

The editor supports two terminal-line history modes:

- `Ctrl + ArrowUp`: previous command from the whole history.
- `Ctrl + ArrowDown`: next command from the whole history / restore draft.
- `Alt + ArrowUp`: previous command matching the current terminal-line prefix.
- `Alt + ArrowDown`: next matching command / restore draft.

History is pulled from the background text buffer, not from the rendered document surface. Sequential duplicate commands are collapsed so repeated adjacent commands appear once, while non-adjacent repeats remain available.

## Review and regression tests

See `docs/HARDENING_REVIEW.md` for findings, decisions, test evidence and known limitations. No new runtime dependencies. Development tests: `node tests/core.mjs` and `python tests/server.py`. Optional browser test: `python tests/browser.py` (requires Playwright and Chromium).
