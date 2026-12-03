# File Atlas: try the demo first

File Atlas turns a phrase into a proposed file operation. You can see what it understood before you let it read anything. This browser prototype works on the built-in demo or a folder you select. It has no file-write or shell adapter.

## Start without giving it a folder

From the File Atlas project directory, serve the checked-in `dist/` directory on loopback and open `http://127.0.0.1:8765/` in your browser:

```sh
python -m http.server 8765 --bind 127.0.0.1 --directory dist
```

Use **Use demo**. The demo uses bundled fixtures; it needs no local folder, WordNet data, or AI subscription. Stop the server with Ctrl+C. Use a free port if 8765 is taken.

## Try two phrases

1. Select **Read README**. The parser identifies a file read and shows `path = README.md`. Select **Run read-only operation**. The result begins with the bundled text:

   ```text
   # Demo workspace

   This read-only workspace demonstrates deterministic file commands.
   ```

2. Select **Show a collision**, which supplies `find notes in .`. The fixture expects two candidates, `find_files` and `search_text`. Choosing one rewrites the input to a more explicit phrase; it does not run a read. Parse the explicit phrase and review it before selecting **Run read-only operation**.

These are expected results from the [demo fixture](dist/js/workspace.js), [browser controls](dist/index.html), and [existing parser checks](verify_frontend.mjs). They are not a new browser test result.

```text
phrase -> parse -> inspect candidate -> explicit run -> bounded read
                       |
                       +-> two meanings -> choose wording -> parse again
```

## Know what the result covers

A search covers the selected workspace and stops at the prototype's documented limits. Check the reported bounds and skipped files before treating a no-match result as meaningful. Use the demo or a disposable folder without sensitive files while learning the interface. The [component README](README.md) records the limits.

The checked-in browser assets are sufficient for the demo. To rebuild after changing the [shared alias catalog](../natural-language-front-end/command_aliases.json), run `python build_data.py` from the File Atlas directory. It reads the catalog from the Natural Language Front End and regenerates `dist/data/command_aliases.json` and `dist/data/manifest.json`. Run `node verify_frontend.mjs` to check the demo fixtures against the regenerated data.

[Back to the NLP suite reader map](../../START_HERE.md)
