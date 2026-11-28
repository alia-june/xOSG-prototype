# UPW 0.1.1 — hardening R1 validation

Date: 28 November 2026. Scope: the standalone Universal Program Wrapper reference kit, retaining protocol `upw/0.1`. Repairs cover supported-contract checks, legacy timeout/output handling, raw evidence, readiness, native outcomes and CLI errors. This record supplements the [original publication history](PUBLICATION_NOTES.md).

## Reproduce

From this project directory:

```bash
python validate.py
python -W error::ResourceWarning -m unittest discover -s tests -v
```

Qualification host: Windows, CPython 3.14.3, 64-bit. The implementation uses the standard library; no dependencies were installed. The public source supports Python 3.11 and later, but this repair was exercised on the stated host/interpreter only.

## Bounded exercised behavior

The suite contains **34 tests**, including these campaigns:

- **500 deterministic malformed-input cases**, seed `20261128`, with process-launch assertions: rejected inputs must not start a child.
- **12 alternating timeout/output-overflow cycles**, checking direct-child reaping, absence of remaining UPW worker threads for the fixed fixture and a subsequent successful invocation.
- Individual stdout, stderr and combined overflow, exact retention boundaries, default budget, and shortened/invalid timeout cases.
- Unread large stdin with timeout; retained output from timed-out processes.
- Invalid declared JSON, empty JSON output, valid JSON null, raw exit mapping and invalid UTF-8/base64 preservation.
- Missing executable/handler readiness, launch failure, explicit native outcomes, malformed native returns, non-mutation and opaque context carriage.
- Real CLI subprocess checks for JSON-only stdout on handled errors, help, startup, timeout, overflow and normalization failure.

All child invocations use the current Python interpreter and `tests/fixtures/child.py`. Native handlers are synthetic local callables. CLI manifests use temporary directories. No real user programs, network services or persistent system settings are exercised.

`validate.py` checks required files, Python syntax, strict schema/example JSON parsing, package version, example contracts and selected schema/runtime limit consistency. It does not invoke wrapped programs or provide general JSON Schema certification.

## Result and proof boundary

**34 tests passed** with ResourceWarnings treated as errors. The package validator passed. Publication preflight additionally checks exact approved file coverage, unchanged retained files, documentation links and identifier disclosure. Local execution logs and file hashes are retained separately from the public kit.

The tests qualify the supplied fixtures on the stated host. They do not establish process-tree containment, native timeout/memory containment, policy authorization, semantic correctness of external programs or readiness for orchestration deployment. The byte limit bounds retained stdout/stderr, not total response size or system resource consumption. There was no independent reviewer or additional-platform runtime qualification in this batch.
