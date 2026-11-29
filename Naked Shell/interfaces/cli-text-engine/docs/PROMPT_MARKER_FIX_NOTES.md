# Prompt Marker Empty-Line Fix Notes

## Change

The prompt marker now follows the actual terminal DOM position, including a final empty line created by pressing Enter.

## Previous Failure Mode

The previous implementation measured the final non-empty text node. After pressing Enter, the browser could create a new final empty block, but because that block had no text node, the marker stayed on the previous line until text was typed.

## Current Behavior

- The external `>` marker tracks the final editable line even when it is empty.
- Pressing Enter on the final line moves the marker to the new blank line immediately.
- Pressing Escape moves the caret to the terminal position of the final line, including blank final lines.
- The marker remains outside the editable text content.
