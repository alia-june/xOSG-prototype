# UPW protocol upw/0.1 — implementation 0.1.1

## Requests and supported validation

```json
{
  "protocol": "upw/0.1",
  "request_id": "R-123",
  "kind": "invoke",
  "operation_id": "F008",
  "input": {},
  "provenance": {},
  "authority_context": {},
  "options": {"timeout_ms": 5000}
}
```

Every request requires the protocol, a nonempty string request ID and a recognized kind. `invoke` additionally requires an existing operation ID and an input object. Other kinds are `describe`, `operations`, `schema`, `version` and `status`. Optional input, provenance, authority context and options must be objects when present. Unknown request fields and options are rejected. The sole supported option is `timeout_ms`.

JSON input rejects duplicate keys, nonfinite numbers, trailing data and malformed syntax. Embedded calls accept built-in JSON data types only, rejecting cycles, non-string object keys and nonfinite floats. Boolean values do not satisfy integer or number fields. Schema documents describe the supported contract; runtime checks are handwritten, with additional host/operation checks. This is not a general JSON Schema execution engine.

The manifest version remains `upw-manifest/0.1`. Program and operation identities must be nonempty; operation IDs must be unique. Additional program/operation metadata is carried without granting it operational meaning. Input declarations support `fields`, `allow_extra`, and field `type`/`required`. Types are `any`, `string`, `integer`, `number`, `boolean`, `object`, `array`; no general nested-schema evaluation is provided. Unsupported input/adapter declaration fields are rejected.

## Responses and outcomes

Responses contain `protocol`, `request_id`, `wrapper_outcome`, `operation_id`, `result`, `raw`, `diagnostics` and `evidence`. Absent operation/result/raw values use JSON `null`. Outcomes are `SUCCESS`, `NO_CHANGE`, `PARTIAL`, `FAILED`, `ABORTED`, `UNKNOWN`, `WRAPPER_ERROR`.

A legacy exit code maps through the adapter's `exit_map`, otherwise zero means `SUCCESS` and nonzero means `FAILED`. Captured raw evidence survives a normalization error. Pre-launch failure has no raw process result. Interruption from timeout, output overflow or incomplete capture/cleanup returns `ABORTED`. Malformed declared JSON returns `WRAPPER_ERROR`; empty output is invalid JSON, while literal `null` is a valid normalized result.

The CLI writes one JSON response for handled argument, startup, parsing, validation and invocation failures. Exit status is 2 for `WRAPPER_ERROR`, otherwise 0. Consumers must inspect `wrapper_outcome`: CLI status 0 can accompany `FAILED` or `ABORTED`. `--help` returns a JSON usage result. Fatal interpreter/OS termination and unavailable output streams cannot guarantee a response.

## Legacy adapter

The adapter declares `type: legacy_cli` and an absolute host-valid executable path. Optional fields are `argv`, `env`, `inherit_env`, `stdin_param`, `stdout`, `exit_map`, `timeout_ms`, `max_output_bytes`.

Each argv template is a literal string, a named parameter with optional `required`, or a named boolean parameter with a `flag`. Each value becomes one argv element; non-string parameters are compact JSON. No shell command is constructed. NUL bytes in executable paths, arguments or environment entries are rejected. `env` supplies static string values; only names listed in `inherit_env` are copied from the parent. If provided in the input, `stdin_param` supplies text or compact JSON encoded as UTF-8.

`timeout_ms` is an integer from 1 to 3,600,000; booleans, zero, negatives, fractions and nonfinite values are invalid. The adapter default is 30,000 ms. A request can shorten but cannot exceed that ceiling. The deadline monitors the direct child after process creation; process startup, final termination and capture drainage add overhead. Cleanup allows up to one second for direct-child waiting and a shared one-second thread-drain grace. This is not a hard end-to-end execution deadline.

`max_output_bytes` is a manifest integer from 1 to 16,777,216, default 1,048,576. It is shared across stdout and stderr and cannot be overridden by a request. Concurrent readers retain no more than that combined byte count. Observing overflow triggers direct-child termination if it is still running, `ABORTED`, and explicit truncation. Which stream occupies the budget depends on scheduling. Observed counts cover bytes actually read; they are not an accounting of everything the process emitted.

`stdout` selects `text` (default), `lines` or `json`. Text/lines may use replacement characters for invalid UTF-8 while explicitly reporting loss. Declared JSON requires valid UTF-8 and strict JSON.

## Raw capture

Legacy `raw` includes:

| Field | Meaning |
| --- | --- |
| `exit_code` | Numeric exit code, or null if unavailable |
| `stdout`, `stderr` | Retained bytes decoded for display |
| `timed_out` | Timeout was the selected stopping reason |
| `output_limit_exceeded` | More bytes were observed than could be retained |
| `output_truncated` | Overflow or incomplete/error capture |
| `streams_complete`, `stdin_complete` | Capture/drain and input-delivery status |
| `process_reaped` | Direct child was waited for successfully |
| `captured_bytes`, `max_output_bytes` | Retained combined byte count and its budget |
| `observed_bytes` | Per-stream bytes read, including detected overflow |
| `stdout_decoding_loss`, `stderr_decoding_loss` | Display decoding needed replacements |
| `stdout_base64`, `stderr_base64` | Exact retained affected bytes, present on decoding loss |

Base64 preserves only retained bytes; truncation cannot be reconstructed. JSON escaping, base64, normalized results and metadata can make a response larger than the capture budget.

## Native handlers and readiness

A native adapter declares only `type: native`. Embedded callers register a callable for that operation. It receives copied input and context. It must return a JSON-safe object containing an explicit valid `wrapper_outcome`; missing/invalid outcomes and handler exceptions return `WRAPPER_ERROR`. Outcome extraction occurs on a copy of the returned object. Native timeout declarations and invocation timeout options are rejected because native containment is not implemented. The CLI does not dynamically import handlers.

`status` reports each operation: executable file availability and executable-access check, or native-handler registration, with an overall conjunction. These observations are host-sensitive and subject to change; `authorization_evaluated` is false. They are not signature checks, a permission grant or proof of launch success.

## Authority and evidence

Provenance and `authority_context` are opaque data available to the adapter context; UPW does not enforce them as authorization. Capability evidence levels are `declared`, `discovered`, `tested`, `observed`, `attested`, with no automatic promotion. Invocation evidence records an attempted adapter execution, not semantic correctness.

There is no descendant-process containment, sandbox, side-effect enforcement or native in-process resource bound. Integrators must supply and qualify those layers separately.

[Architecture](ARCHITECTURE.md) · [Validation record](REPAIR_VALIDATION.md)
