# Naked Shell — Interfaces

![Scope](https://img.shields.io/badge/scope-interface%20prototypes-informational)
![Execution authority](https://img.shields.io/badge/shell%20execution%20authority-not%20granted-lightgrey)

This directory contains standalone interface prototypes within [Naked Shell](../README.md), part of the [xOSG prototype repository](../../README.md).

The interfaces provide surfaces for authoring, editing, navigation, and inspection. Their presence here establishes project organization, not an implemented connection to a common shell runtime.

## Project index

| Project | Interface | Purpose | Entry point |
| --- | --- | --- | --- |
| [CLI Text Engine](cli-text-engine/README.md) | CLI-oriented rich text editor | Text input, command history, context-switch autocomplete, and diagnostics | [index.html](cli-text-engine/index.html) |
| [Scaffold Walker](scaffold-walker/README.md) | Graphical hierarchical editor | Build and navigate generic tree structures with live Markdown output | [Standalone v0.8 HTML](scaffold-walker/scaffold_walker_slim_v0_8.html) |
| [Slash Navigator](slash-navigator/README.md) | Keyboard-driven Python terminal navigator | Browse parent and child directories; standalone R6 research preview tested on Linux | [slash_navigator.py](slash-navigator/slash_navigator.py) |

## System context

```mermaid
flowchart TD
    X["xOSG prototype repository"] --> N["Naked Shell — shell design"]
    N --> I["Interfaces — authoring and interaction"]
    I --> C["CLI Text Engine"]
    I --> S["Scaffold Walker"]
    I --> V["Slash Navigator"]
    V --> D["Local directory navigation"]
    C --> T["Editable text and command-oriented input"]
    S --> H["Hierarchical data and Markdown"]
    T -. "future contract required" .-> B["Shell receiving boundary — not implemented here"]
    H -. "future contract required" .-> B
```

Solid lines represent repository organization or local interface outputs; dashed lines represent possible future integration, not implemented runtime connections.

## Operating boundaries

- Each project has its own README, entry point, dependencies, and documented operating procedure.
- Scaffold Walker is a dependency-free, browser-local authoring tool.
- CLI Text Engine uses a local static server for ES modules and includes an optional server control surface; refer to its README for details.
- No interface's placement establishes an execution contract, a shared parser, or permission to execute arbitrary shell commands.

## Development organization

Place new interfaces in their own project directories with a README identifying their purpose, operating instructions, data boundaries, dependencies, and verification status. Keep prototype-specific implementation details within the project, and update this index when a new interface is staged.

See the [repository licensing guidance](../../LICENSING.md).
