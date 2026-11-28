# Universal Program Wrapper architecture — 0.1.1

UPW separates a common request/response interface from a program's semantics and from any surrounding execution policy.

```text
caller -> strict JSON copy/parser -> supported contract checks
       -> operation lookup -> readiness observation -> adapter
       -> retained raw evidence + normalization -> JSON response
```

The transport-neutral core accepts structured requests. The CLI reads one request from stdin and emits one JSON response to stdout, with startup diagnostics on stderr. Manifest construction copies configuration; exposed manifest/operation views and introspection results are separate copies. Request metadata is untrusted data, even when labelled authority or provenance.

## Contract and dispatch

The manifest binds stable operation IDs to supported input definitions and either a legacy CLI adapter or a registered native handler. Aliases do not replace operation identity. Handwritten validation checks the supported contract described in the schema files, including strict types, known execution options, duplicate operation refusal and bounded integer limits. Host path checks and request-versus-adapter limits are runtime checks rather than generic schema interpretation.

Controls expose description, operations, schema locations, version and per-operation readiness. A successful control response does not promote a declaration into attestation. Readiness observes the current executable/handler configuration and explicitly leaves authorization unevaluated.

## Legacy execution and capture

The legacy path constructs individual argv elements and an explicit environment, then starts an absolute executable with `shell=False`. Two pipe readers share a locked retained-byte budget. An optional input writer prevents a child that ignores stdin from blocking the monitoring loop. A monotonic deadline and overflow event trigger direct-child termination when necessary. Direct-child waiting and thread drainage use bounded grace intervals; capture buffers are frozen before producing the response.

Retained raw exit/stdout/stderr and capture/cleanup flags are assembled before normalization. Text or line output can report decoding loss with exact retained bytes in base64. Declared JSON is parsed strictly; normalization failure returns a wrapper error with the raw process evidence attached. Timeout, output overflow and incomplete capture return `ABORTED` rather than a complete admitted result.

The budget bounds retained process bytes, not total memory or response size. Descendants can outlive the direct child or retain inherited handles. This implementation supplies no process-tree containment guarantee; incomplete drainage must remain visible. See [SPEC.md](SPEC.md) for deadline and cleanup semantics.

## Embedded native execution

Native handlers run synchronously in the caller's process with copied input/context. The handler must return a JSON-safe object and an explicit valid outcome. The wrapper copies that return value before extracting the outcome, preserving the handler's object. An exception or missing outcome becomes `WRAPPER_ERROR` with attempted-invocation evidence. Native timeouts and memory containment are not implemented; unsupported timeout declarations/options are refused.

## Surrounding layers

Authority grants, privilege elevation, `sf-Program-Access`, side-effect enforcement, BitCore semantic verification, State Frames/State Witnesses, catalogs and kernel/driver behavior remain outside UPW. This release does not integrate those layers into orchestration. It is a reference kit with bounded local synthetic validation, not an OS execution security boundary.

[Overview](README.md) · [Protocol](SPEC.md) · [Validation](REPAIR_VALIDATION.md) · [Original canon](CANON.md)
