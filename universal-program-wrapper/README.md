# Universal Program Wrapper 0.1.1

UPW gives explicitly declared programs and tools a common JSON boundary: discover an operation, validate its inputs, invoke its configured adapter, and receive a structured outcome with retained process evidence. It is a standalone Python reference kit for AI tooling and other callers that need a consistent program interface.

Release 0.1.1 hardens validation, timeout ceilings, bounded process-output capture, native-handler outcomes and the CLI failure path. The wire protocol remains `upw/0.1`. See the [repair validation record](REPAIR_VALIDATION.md) for exercised behavior and limits.

## Provided capabilities

- `describe`, `operations`, `schema`, `version` and per-operation `status` controls.
- Handwritten checks for the supported manifest and request contract, with accompanying JSON Schema documents.
- Legacy CLI dispatch through an exact absolute executable path, individual arguments, `shell=False`, and explicitly constructed environment variables.
- Positive integer timeouts: a request can shorten its adapter ceiling.
- A combined retained stdout/stderr budget: 1 MiB by default, configurable up to 16 MiB in the manifest.
- Raw exit code and retained streams alongside the normalized outcome, including normalization errors, timeouts and output overflow.
- Explicit invalid-UTF-8 diagnostics and base64 copies of affected retained streams.
- Embedded native handlers with an explicit outcome and JSON-safe result; handler return objects remain unmodified.
- Provenance and authority-context carriage as data.

## Run the kit

Use Python 3.11 or later. No runtime dependencies beyond the standard library are required.

```bash
python -m upw.cli --manifest examples/python_manifest.json < examples/request_describe.json
```

Replace the example executable placeholder with the exact path valid on the host before invoking it. Inspect and authorize the configured program separately. The CLI accepts one request and writes one JSON response; human startup diagnostics go to stderr. `--help` also returns JSON.

```bash
python validate.py
python -W error::ResourceWarning -m unittest discover -s tests -v
```

The validator performs static/package checks without invoking a wrapped program. The tests invoke only the supplied synthetic fixture through the current Python interpreter, plus synthetic in-process handlers.

## Operating boundary

Executable availability and handler registration are readiness observations. They do not grant authority, establish trust, enforce declared side effects, or prove that a future launch will succeed. Manifest evidence levels do not promote themselves.

Legacy timeout and overflow handling terminates the direct child when needed and reports capture/cleanup status. It does not contain descendants. Native handlers run in process without timeout or memory containment. The capture budget bounds retained process bytes; it does not bound total response size, request/native-result memory, child memory, disk writes or CPU consumption.

The surrounding safety-policy layer, `sf-Program-Access`, BitCore verification, catalogs, State Frames/State Witnesses and kernel/driver behavior are outside this kit. No orchestration integration or deployment is included.

[Protocol specification](SPEC.md) · [Architecture](ARCHITECTURE.md) · [Source canon](CANON.md) · [Changelog](CHANGELOG.md) · [Publication history](PUBLICATION_NOTES.md)
