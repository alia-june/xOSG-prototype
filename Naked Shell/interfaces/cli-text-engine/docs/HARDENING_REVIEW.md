# Source-bound hardening review

Source: `cli-text-buffer-ctrl-alt-history-hardened.zip`. Original source archive is unchanged. The existing vanilla HTML/CSS/JS UI, four pages, command JSON, external prompt indicator, Python standard-library launcher and keyboard semantics are retained. Historical documentation and original uploaded HTML are preserved but are not served by the Python launcher.

## Findings and changes

| Area | Observed defect / risk | Applied change |
|---|---|---|
| History | Single-line document could return its draft as history; filtered-out commands incorrectly collapsed nonadjacent repeats; trimming/case-folded equality changed commands | Exclude terminal draft; deduplicate exact adjacent nonempty commands before prefix filtering; retain command whitespace/case; exclude clipped leading command |
| History replacement | `Selection.modify(...lineboundary)` selected a visual row, not necessarily a complete logical line | Shared DOM projection provides terminal start; compare selected text with logical terminal line and reject mismatches/atomic objects before deleting |
| Mode switching | Independent buffer-version invalidation could treat recalled command as original draft | Carry original draft across mode changes while resetting navigation index for target mode; external edits establish new draft |
| Text projection | Collapsed repeated newlines and stripped some meaningful trailing breaks | Preserve distinct blank blocks and logical line breaks; treat final caret-placeholder BR as non-text; add pure-text update API |
| Responsiveness | Full projection on every input, repeated analysis, costly transient caret probes and unbounded token generation | Mark buffer dirty and refresh at debounced demand boundary; cache keyed by buffer version and tokenizer revision; prefer non-mutating geometry; bound token scan and token count; show partial counts |
| Tokenizer | ASCII word boundaries missed non-Latin words; zero-length Unicode rules could fail to advance; email matcher costly on long input | Unicode letters/marks, code-point-safe advancement, bounded email components; revision-aware cache |
| Autocomplete | Stale DOM ranges, pending callbacks after leaving page, IME interference, partial replacement of long tokens | Validate live prefix and range, cancel pending work, restrict popup to focused Main editor, suppress IME shortcuts, reject overlong prefixes, cap candidate labels |
| Seed JSON | Duplicate 64-character context IDs could loop indefinitely; reserved IDs could collide | Suffix fits within limit, reserve virtual/runtime/none IDs, bound JSON and context count, timeout fetch |
| Debug | Snapshots accumulated without limit; huge log payloads; errors not captured | 20 snapshots; 64 Ki code-unit serialized payload cap with 4096-character individual strings; clear snapshots and log; global error/rejection recording |
| Server | Broad static file exposure, no Host/Origin validation, status GET bypassed API-disable flag, malformed inputs and blocked terminal input during remote shutdown | Loopback-only bind; allowlisted static assets, deny traversal/symlinks/listings; exact Host/Origin + custom request header; protected POST only; strict media type, body limits and JSON validation; bounded concurrency, socket timeout; main thread observes shutdown even when CLI prompt is waiting |
| UI server | Raw JSON shutdown had no confirmation; success detection was permissive | Confirm shutdown in raw JSON surface too; require explicit true response; report viewer-open failure |
| Images | Empty files accepted; async image insert could steal focus from another page; marker could become stale after decoding | Reject empty files; cancel insert when editor loses focus; refresh marker after image load and remove failed decode |

## Explicit design decisions

- Keep the existing 50 Mi UTF-16 code-unit text-buffer cap. No separate logical-line length limit. The editor DOM itself is not capped or truncated by this buffer.
- Analysis is bounded independently: most recent 1,000,000 code units, up to 50,000 token matches. Counts and suggestions can be incomplete for very large documents; diagnostic counts are explicitly marked partial. Completion prefix length 128; candidate label length 256. These are autocomplete limits only, not editing or history limits.
- Preserve historical command case and whitespace. Matching search remains case-insensitive. Switching Ctrl/Alt modes restarts the target mode with the original draft rather than preserving two independent positions.
- Retain a 200-entry history navigation bound. The history is derived from preceding nonempty document lines, not an execution log. No shell commands are executed.
- Static server now refuses non-loopback hosts and unlisted files. Control clients must use the printed exact origin and add the required header. No additional runtime dependency introduced.

## Verification

- Node core regression suite: PASSED (history/dedup/prefix/draft restoration, cross-mode navigation, two-million-code-unit logical line, clipped history, Unicode and zero-length tokenizer rules, cache invalidation, duplicate context identifiers, all contexts off, bounded debug snapshots, mock DOM logical-line projection).
- Actual HTTP server regression suite: PASSED (asset access, blocked private files/traversal/Host and Origin violations, required control header, disabled API, JSON/body validation, echo/status, shutdown and process exit).
- All JS source syntax checks and Python compilation: PASSED.
- Browser regression suite: BLOCKED before navigation by environment Chromium policy (`net::ERR_BLOCKED_BY_ADMINISTRATOR`). Included the test for execution on a permitted browser environment. No claim of browser-level verification of prompt geometry, native selection behavior, UI switching or autocomplete rendering.

## Remaining risks and limits

No benchmark was performed; the changes reduce repeated synchronous work but do not establish measured latency gains. The DOM projection and token analysis still execute on the main thread; the buffer is not a worker, rope, or virtualized surface. Large images, extremely deeply nested markup, custom pathological regular expressions and browser undo/redo integration remain areas for further testing. Local native processes can forge control headers; this server is not an authentication boundary against local malware. No OS-specific Edge launch test was performed. Debug exports can contain document-derived tokens and should be treated as potentially sensitive. Existing historical notes may describe older implementations; this review describes the current changes.
