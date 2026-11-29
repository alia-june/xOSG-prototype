# Command History Navigation

## Whole-history navigation

- `Ctrl + ArrowUp` moves to the previous non-empty command line.
- `Ctrl + ArrowDown` moves forward through the history list.
- Moving forward past the newest history entry restores the draft line that was present before whole-history navigation began.

Whole-history navigation does not use the current line as a search prefix.

## Matching-history navigation

- `Alt + ArrowUp` moves to the previous command that matches the current terminal-line prefix.
- `Alt + ArrowDown` moves forward through the matching command list and eventually restores the draft line that was present before matching navigation began.

Matching is case-insensitive and prefix-based. For example, typing `cd` and pressing `Alt + ArrowUp` searches prior command lines beginning with `cd`. If the terminal line is empty, matching navigation falls back to the full history set.

## Duplicate handling

Sequential duplicate commands are collapsed. For example:

```text
ls
ls
pwd
ls
```

With a blank final prompt after those four commands, the reverse history sequence becomes:

```text
ls
pwd
ls
```

The adjacent `ls` entries are represented once. The earlier non-adjacent `ls` remains available.

## Implementation notes

History is extracted from the background text buffer by reverse-scanning newline boundaries. It does not split the whole buffer into an array, so very long logical lines remain bounded by the global text-buffer size rather than by a separate line-size limit.

History deduplication compares exact command strings, preserving case, spaces and arguments; matching remains case-insensitive. Deduplication occurs before filtering. The final line is not part of completed history. Switching navigation modes restarts the target mode using the original draft, provided the current line was not independently edited. History replacement uses a logical DOM range, not a visual wrapped-line boundary; it rejects ranges that contain atomic rich objects or do not match the projected text. Up to 200 history entries are retained per navigation session. Clipped leading commands are excluded.
