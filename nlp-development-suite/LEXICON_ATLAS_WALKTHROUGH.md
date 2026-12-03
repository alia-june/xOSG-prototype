# Lexicon Atlas: follow a spelling through the data path

Lexicon Atlas looks up evidence about a spelling. It keeps candidate senses, records attached by other sources, and suggested interpretations distinguishable. That matters to the NLP suite: a lookup can inform a later interpretation without choosing a meaning for the reader or granting authority to run a command.

## Work through an invented spelling

The [data-path regression fixture](projects/lexicon-atlas/tests/test_data_path.py) uses two invented spellings. Follow `florbin` through its records:

```text
florbin
  word shard:     synthetic-florbin-tool, synthetic-florbin-bird
  sense records:  an invented hand tool; an invented migratory bird
  lexical shard:  F L AO1 R B IH0 N; florbins
  archive shard:  a separate synthetic archive definition
  relation:       the tool sense's synset has an associated target, tavrel
```

This is a readable transcription of the test data, not terminal output or a claim about a real word. The same spelling has two senses. The pronunciation and archive records are separate evidence; neither settles which sense is intended. The test checks that the relevant records can be retrieved separately over loopback HTTP and that the semantic target resolves. It also checks an absent spelling and rejects a corrupted gzip asset.

## Check this path without a dictionary

From the Lexicon Atlas directory:

```sh
python -B -m unittest discover -s tests -v
```

The recorded reference suite expects seven passing tests (ending in `OK`), including `test_finalized_fixture_validates_and_serves_browser_paths`. It generates the corpus-free fixture in a temporary directory, so this command does not populate the real browser dataset.

## Follow the boundary into the rest of the suite

- [Lexicon Atlas implementation](projects/lexicon-atlas/README.md): Inspect the browser views, supported sources, and optional desktop scaffold.
- [Local data setup](projects/lexicon-atlas/DATA_INSTALLATION.md): Prepare external sources yourself and finalize them before using the browser. The code-only checkout ships no dictionary.
- [Natural Language Front End](projects/natural-language-front-end/README.md): See the related distinction between candidate sentence parses and a selected interpretation.
- [Suite map](START_HERE.md): Choose the next experiment.
