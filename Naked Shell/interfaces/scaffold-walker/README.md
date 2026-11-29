# Scaffold Walker

![Version](https://img.shields.io/badge/version-0.8-blue)
![Runtime](https://img.shields.io/badge/runtime-browser-informational)
![Dependencies](https://img.shields.io/badge/external%20dependencies-none-brightgreen)

A generic graphical editor for constructing and walking hierarchical scaffolds. Every branch and leaf is an editable text field. The tree remains visible during navigation, and a second pane emits live Markdown.

Part of the [Naked Shell interfaces collection](../readme.md). This is an independent authoring surface, not a shell interpreter or execution adapter.

## Run

1. Download [scaffold_walker_slim_v0_8.html](scaffold_walker_slim_v0_8.html).
2. Open it in a modern desktop browser.
3. Select the root and begin creating branches and leaves.

No installation, build step, server, or external library is required. GitHub's HTML source viewer does not run the application; open the downloaded file locally.

## Workspace

```text
+------------------------------------------------------+
| Move / Indent / Undo / Expand / Auto-name            |
+---------------------------+--------------------------+
| SCAFFOLD                  | MARKDOWN                 |
|                           |                          |
| v ROOT                    | # ROOT                   |
|   v Branch                | - Branch                 |
|     - Leaf                |     - Leaf               |
|                           |                          |
| Selection / node count    | Copy / Save .md          |
+---------------------------+--------------------------+
```

The left pane owns the editable hierarchy. The right pane is read-only generated Markdown; collapsed branches are included in the output. Choose nested-list or fenced text-tree format.

## Interaction

Hover over or near a node to reveal its child, sibling, and delete controls. A separate selection dot identifies the selected field. Selection alone does not reveal the contextual controls.

With **Auto-name** off, creating a child or sibling opens its inline editor. With it on, new nodes receive sequential names such as `node-1` and `node-2` without opening an editor. Contextual operations commit an active text edit before acting; branch deletion requires confirmation.

| Key | Action |
| --- | --- |
| Up / Down | Walk visible fields |
| Left / Right | Collapse or walk to parent / expand or walk to first child |
| Enter / F2 | Edit selected field |
| Escape | Cancel inline edit |
| Insert | Add child |
| Shift + Insert | Add sibling |
| Delete | Delete selected branch in navigation mode |
| Alt + Up / Down | Reorder among siblings |
| Ctrl + Left / Right | Outdent / indent |
| Ctrl + Z / Ctrl + Y | Undo / redo |
| Ctrl + S | Export JSON |

During text editing, Delete removes a character rather than a branch. The root cannot be deleted or given a sibling.

## Data model

```json
{
  "id": "example-root",
  "text": "ROOT",
  "expanded": true,
  "children": [
    {
      "id": "example-child",
      "text": "Branch",
      "expanded": true,
      "children": []
    }
  ]
}
```

The recursive node structure is domain-independent. Text is user content; the program does not assign domain semantics or execute text as instructions.

```mermaid
flowchart LR
    U["Keyboard / pointer"] --> E["Tree editor"]
    E --> M["Recursive node model"]
    M --> V["Visible hierarchy"]
    M --> P["Markdown projection"]
    M --> J["JSON import / export"]
    M --> L["Browser-local storage"]
```

This diagram describes the standalone interface's local data flow, not a connection to Naked Shell's future runtime.

## Persistence and export

- JSON is the editable scaffold format; use the Data panel to import or export it.
- Markdown and plain-text tree export are presentation formats.
- Browser-local storage provides autosave where supported. Storage can vary with browser profile, origin, or local-file location. Export JSON before moving the HTML file, changing browsers, or clearing storage.
- Undo and redo operate within the current session; they are not a durable revision history.

## Status and integration boundary

Version 0.8 is a standalone interface prototype. Its placement under Naked Shell does not establish a shared runtime, shell command grammar, execution bridge, or external authority. Integration would require a separate receiving contract and validation.

The HTML is retained as the original versioned artifact. This documentation and directory reorganization do not modify its implementation or constitute a new functional test.

See the [repository licensing guidance](../../../LICENSING.md).
