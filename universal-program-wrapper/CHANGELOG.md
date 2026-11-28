# Changelog

## 0.1.1 — 28 November 2026

- Align supported manifest/request checks and schema declarations; reject malformed types, nonfinite JSON values, duplicate keys and unsupported execution options.
- Enforce positive integer timeouts and prevent requests extending adapter ceilings.
- Bound combined retained stdout/stderr bytes and report overflow, capture completeness and direct-child cleanup.
- Preserve raw exit/streams on normalization errors and timeouts; report invalid UTF-8 with exact retained bytes as base64.
- Report per-operation executable/handler readiness without implying authorization.
- Require explicit native outcomes and preserve handler return objects.
- Return one JSON CLI response for handled startup and invocation errors.
- Expand synthetic regression, malformed-input and repeated-failure tests; document remaining containment and resource limits.
- Retain protocol `upw/0.1` and original examples/canon. No new dependencies or orchestration integration.

## 0.1.0

- Extracted Universal Program Wrapper from the surrounding driver/safety/BitCore architecture.
- Added JSON control/invocation envelope.
- Added operation manifest and introspection.
- Added legacy CLI adapter with exact executable path, shell-disabled argv construction, bounded timeout, explicit environment inheritance, and raw result preservation.
- Added embedded native handler interface.
- Kept authority grants, safety policy, bitcode semantic verification, cataloging, and kernel behavior outside the unit.
