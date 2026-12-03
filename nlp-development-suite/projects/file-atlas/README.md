# File Atlas

**See what a file command means before you let it read.**

File Atlas is a read-only browser prototype for listing folders, opening text files, and searching by filename or literal text. It uses the same explicit alias catalog as the [Natural Language Front End](../natural-language-front-end/README.md). The parser shows what it understood and leaves the actual read to a separate button. If a phrase has more than one meaning, you get the alternatives instead of a silent guess.

## First run: no personal files needed

From this project directory, serve the checked-in browser files on loopback:

```sh
python -m http.server 8765 --bind 127.0.0.1 --directory dist
```

Open `http://127.0.0.1:8765/` and select **Use demo**. No rebuild, language model, lexical dataset, or local folder selection is needed. Stop the server with Ctrl+C when you’re done; choose a different port if 8765 is occupied.

### Worked example 1: one meaning, one explicit read

Select **Read README**, or enter `show file README.md` and select **Parse command**. The intent panel identifies a file read and shows `path = README.md`. Select **Run read-only operation**. The fixture’s result begins:

```text
# Demo workspace

This read-only workspace demonstrates deterministic file commands.
```

### Worked example 2: two meanings, no automatic read

Select **Show a collision** to try `find notes in .`. The fixture expects two possible capabilities: `find_files` and `search_text`. One searches filenames; the other searches file contents. Choosing a candidate rewrites the phrase. Parse that explicit phrase, review its target, and run only the operation you want.

```text
phrase -> parse -> review -> run read-only operation
             |
             +-> multiple meanings -> choose wording -> parse again
```

These are expected demo outputs from the [bundled fixtures](dist/js/workspace.js) and [parser checks](verify_frontend.mjs), not a browser certification. The [walkthrough](WALKTHROUGH.md) gives the full sequence.

## What comes out

| Operation | Result | How to read it |
| --- | --- | --- |
| List | Entries in one directory | File and directory names, not their contents |
| Read | UTF-8 text from one file | One bounded file read |
| Find | Matching file paths | Name matches, not evidence about the contents |
| Search | Matching paths, line numbers, and text | Literal matches within the reported search limits |

**Choose folder** gives the page read access to the directory you select. The browser’s directory-input fallback is available when its folder-handle API is not. Files are processed in the browser session; the prototype has no upload adapter, file-write adapter, shell, subprocess, or LLM provider. Start with a disposable folder when moving beyond the demo.

## Limits and verification

- Directory listing: **500 entries**.
- Individual text read: **128 KiB**, valid UTF-8, no NUL bytes.
- Recursive search: **1,000 files**, **200 directories**, **8 MiB** of text input, and **50 results**.
- Recursive search skips `.git`, `.venv`, `.wn_data`, and `__pycache__`. Check the result’s bounds and skipped-file messages before interpreting no matches as absence.

After editing the [shared alias catalog](../natural-language-front-end/command_aliases.json), run these commands from this directory:

```sh
python build_data.py
node verify_frontend.mjs
```

The builder regenerates the local browser catalog and its manifest. The fixture check covers parsing, ambiguity, and bounded demo behavior; it does not test every browser or filesystem.

[Back to the NLP suite reader map](../../START_HERE.md)
