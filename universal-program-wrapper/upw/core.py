from __future__ import annotations

import base64
import json
import math
import os
import re
import subprocess
import threading
import time
from typing import Any, Callable, Mapping

PROTOCOL = "upw/0.1"
CONTROL_KINDS = {"describe", "operations", "schema", "version", "status", "invoke"}
EVIDENCE_LEVELS = {"declared", "discovered", "tested", "observed", "attested"}
OUTCOMES = {"SUCCESS", "NO_CHANGE", "PARTIAL", "FAILED", "ABORTED", "UNKNOWN", "WRAPPER_ERROR"}
DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS = 30000, 3600000
DEFAULT_OUTPUT_BYTES, MAX_OUTPUT_BYTES = 1048576, 16777216
NativeHandler = Callable[[Mapping[str, Any], Mapping[str, Any]], dict[str, Any]]


class WrapperError(Exception):
    pass


def json_copy(value):
    active = set()
    stack = [(value, False)]
    while stack:
        item, leaving = stack.pop()
        if leaving:
            active.remove(id(item)); continue
        kind = type(item)
        if item is None or kind in (str, bool, int):
            continue
        if kind is float:
            require(math.isfinite(item), "non-finite number"); continue
        require(kind in (dict, list), "only JSON data is accepted")
        require(id(item) not in active, "cyclic data is not JSON")
        active.add(id(item)); stack.append((item, True))
        if kind is dict:
            require(all(type(k) is str for k in item), "JSON keys must be strings")
            stack.extend((v, False) for v in item.values())
        else:
            stack.extend((v, False) for v in item)
    try:
        return json.loads(json.dumps(value, allow_nan=False))
    except (ValueError, TypeError, RecursionError) as exc:
        raise WrapperError("data cannot be represented as JSON") from exc


def parse_json(text):
    def pairs(items):
        result = {}
        for k, v in items:
            require(k not in result, "duplicate JSON key")
            result[k] = v
        return result
    def constant(_value):
        raise WrapperError("non-finite JSON number")
    try:
        return json_copy(json.loads(text, object_pairs_hook=pairs, parse_constant=constant))
    except (ValueError, RecursionError) as exc:
        raise WrapperError("invalid JSON") from exc


def require(condition, message):
    if not condition:
        raise WrapperError(message)


def object_value(value, label):
    require(type(value) is dict, label + " must be an object")
    return value


def string_value(value, label, nonempty=True):
    require(type(value) is str and (bool(value) or not nonempty), label + " must be a string" + (" with content" if nonempty else ""))
    return value


def keys(value, allowed, label):
    require(not (set(value) - set(allowed)), label + " contains unsupported fields")


def limit(value, maximum, label):
    require(type(value) is int and 1 <= value <= maximum, f"{label} must be an integer from 1 through {maximum}")
    return value


def diagnostic(kind, message, **extra):
    return {"type": kind, "message": message[:2048], **extra}


class _Capture:
    def __init__(self, maximum):
        self.maximum = maximum
        self.buffers = {"stdout": bytearray(), "stderr": bytearray()}
        self.observed = {"stdout": 0, "stderr": 0}
        self.lock = threading.Lock()
        self.exceeded = threading.Event()
        self.errors = []
        self.frozen = False

    def read(self, stream, name):
        try:
            while True:
                with self.lock:
                    if self.frozen:
                        break
                    remaining = self.maximum - sum(map(len, self.buffers.values()))
                block = stream.read(min(4096, remaining + 1))
                if not block:
                    break
                with self.lock:
                    if self.frozen:
                        break
                    remaining = self.maximum - sum(map(len, self.buffers.values()))
                    self.observed[name] += len(block)
                    self.buffers[name].extend(block[:remaining])
                    if len(block) > remaining:
                        self.exceeded.set(); break
        except (OSError, ValueError):
            with self.lock:
                if not self.frozen:
                    self.errors.append(name)
        finally:
            stream.close()

    def freeze(self):
        with self.lock:
            self.frozen = True
            return {k: bytes(v) for k, v in self.buffers.items()}, dict(self.observed), list(self.errors)


class UniversalProgramWrapper:
    def __init__(self, manifest):
        self._manifest = json_copy(manifest)
        self._handlers = {}
        self._validate_manifest()
        self._operations = {op["operation_id"]: op for op in self._manifest["operations"]}

    @property
    def manifest(self):
        return json_copy(self._manifest)

    @property
    def operations(self):
        return json_copy(self._operations)

    @classmethod
    def from_file(cls, path):
        with open(path, encoding="utf-8") as handle:
            return cls(parse_json(handle.read()))

    def register_native(self, operation_id, handler):
        require(type(operation_id) is str and operation_id in self._operations, "unknown operation_id")
        require(self._operations[operation_id]["adapter"]["type"] == "native", "operation is not native")
        require(callable(handler), "handler must be callable")
        self._handlers[operation_id] = handler

    def _validate_manifest(self):
        m = object_value(self._manifest, "manifest")
        require(m.get("manifest_version") == "upw-manifest/0.1", "unsupported manifest version")
        program = object_value(m.get("program"), "program")
        string_value(program.get("program_id"), "program_id")
        for field in ("alias", "version"):
            if field in program:
                string_value(program[field], field, False)
        if "evidence_level" in program:
            require(type(program["evidence_level"]) is str and program["evidence_level"] in EVIDENCE_LEVELS, "invalid program evidence level")
        require(type(m.get("operations")) is list, "operations must be an array")
        seen = set()
        for op in m["operations"]:
            object_value(op, "operation")
            oid = string_value(op.get("operation_id"), "operation_id")
            require(oid not in seen, "duplicate operation_id"); seen.add(oid)
            if "alias" in op:
                string_value(op["alias"], "alias", False)
            evidence = op.get("evidence_level", "declared")
            require(type(evidence) is str and evidence in EVIDENCE_LEVELS, "invalid operation evidence level")
            require("side_effects" not in op or type(op["side_effects"]) is list, "side_effects must be an array")
            inputs = object_value(op.get("input", {}), "input")
            keys(inputs, {"fields", "allow_extra"}, "input")
            require(type(inputs.get("allow_extra", False)) is bool, "allow_extra must be boolean")
            for name, field in object_value(inputs.get("fields", {}), "fields").items():
                string_value(name, "field name"); object_value(field, "field definition")
                keys(field, {"type", "required"}, "field definition")
                require(type(field.get("type", "any")) is str and field.get("type", "any") in {"any", "string", "integer", "number", "boolean", "object", "array"}, "invalid input type")
                require(type(field.get("required", False)) is bool, "required must be boolean")
            self._validate_adapter(object_value(op.get("adapter"), "adapter"))

    @staticmethod
    def _validate_adapter(a):
        kind = a.get("type")
        if kind == "native":
            keys(a, {"type"}, "native adapter"); return
        require(kind == "legacy_cli", "unsupported adapter type")
        keys(a, {"type", "executable", "argv", "env", "inherit_env", "stdin_param", "stdout", "exit_map", "timeout_ms", "max_output_bytes"}, "legacy adapter")
        exe = string_value(a.get("executable"), "executable")
        require(os.path.isabs(exe) and "\0" not in exe, "executable must be absolute without NUL")
        require(type(a.get("argv", [])) is list, "argv must be an array")
        for item in a.get("argv", []):
            object_value(item, "argv item")
            if "literal" in item:
                keys(item, {"literal"}, "literal argv item")
                require("\0" not in string_value(item["literal"], "literal", False), "NUL in literal")
            else:
                keys(item, {"param", "required", "flag"}, "param argv item")
                string_value(item.get("param"), "param")
                require(type(item.get("required", False)) is bool, "argv required must be boolean")
                if "flag" in item:
                    require("\0" not in string_value(item["flag"], "flag"), "NUL in flag")
        if "stdin_param" in a:
            string_value(a["stdin_param"], "stdin_param")
        inherited = a.get("inherit_env", [])
        require(type(inherited) is list, "inherit_env must be an array")
        for name in inherited:
            string_value(name, "environment name")
            require("=" not in name and "\0" not in name, "invalid environment name")
        require(len(set(inherited)) == len(inherited), "duplicate inherited environment name")
        for name, value in object_value(a.get("env", {}), "env").items():
            require(bool(name) and "=" not in name and "\0" not in name, "invalid environment name")
            require("\0" not in string_value(value, "environment value", False), "NUL in environment value")
        require(type(a.get("stdout", "text")) is str and a.get("stdout", "text") in {"text", "json", "lines"}, "invalid stdout mode")
        for code, outcome in object_value(a.get("exit_map", {}), "exit_map").items():
            require(re.fullmatch(r"-?(0|[1-9][0-9]*)", code) is not None and type(outcome) is str and outcome in OUTCOMES, "invalid exit map")
        limit(a.get("timeout_ms", DEFAULT_TIMEOUT_MS), MAX_TIMEOUT_MS, "adapter timeout")
        limit(a.get("max_output_bytes", DEFAULT_OUTPUT_BYTES), MAX_OUTPUT_BYTES, "adapter output limit")

    def _validate_request(self, r):
        object_value(r, "request")
        keys(r, {"protocol", "request_id", "kind", "operation_id", "input", "provenance", "authority_context", "options"}, "request")
        require(r.get("protocol") == PROTOCOL, "unsupported protocol")
        string_value(r.get("request_id"), "request_id")
        require(type(r.get("kind")) is str and r["kind"] in CONTROL_KINDS, "unknown request kind")
        if "operation_id" in r:
            string_value(r["operation_id"], "operation_id")
        for field in ("input", "provenance", "authority_context", "options"):
            if field in r:
                object_value(r[field], field)
        options = r.get("options", {}); keys(options, {"timeout_ms"}, "options")
        if "timeout_ms" in options:
            limit(options["timeout_ms"], MAX_TIMEOUT_MS, "request timeout")
        if r["kind"] != "invoke":
            return
        oid = r.get("operation_id")
        require(type(oid) is str and oid in self._operations, "unknown or missing operation_id")
        require("input" in r, "invoke input is required")
        op = self._operations[oid]; spec = op.get("input", {}); fields = spec.get("fields", {})
        require(spec.get("allow_extra", False) or not (set(r["input"]) - set(fields)), "unexpected input fields")
        types = {"string": (str,), "integer": (int,), "number": (int, float), "boolean": (bool,), "object": (dict,), "array": (list,)}
        for name, definition in fields.items():
            require(not definition.get("required", False) or name in r["input"], "missing required input")
            expected = definition.get("type", "any")
            if name in r["input"] and expected != "any":
                require(type(r["input"][name]) in types[expected], "input has wrong type")
        if "timeout_ms" in options:
            require(op["adapter"]["type"] == "legacy_cli", "native timeout containment is not implemented")
            require(options["timeout_ms"] <= op["adapter"].get("timeout_ms", DEFAULT_TIMEOUT_MS), "request timeout exceeds adapter ceiling")

    def _readiness(self, op):
        a = op["adapter"]
        if a["type"] == "native":
            ready = op["operation_id"] in self._handlers
            reason = "handler_registered" if ready else "handler_not_registered"
        else:
            exists = os.path.isfile(a["executable"])
            ready = exists and os.access(a["executable"], os.X_OK)
            reason = "executable_available" if ready else ("executable_not_executable" if exists else "executable_missing")
        return {"operation_id": op["operation_id"], "adapter": a["type"], "ready": ready, "reason": reason, "authorization_evaluated": False}

    def handle(self, request):
        rid = request.get("request_id", "") if type(request) is dict else ""
        oid = request.get("operation_id") if type(request) is dict else None
        rid = rid if type(rid) is str else ""; oid = oid if type(oid) is str else None
        try:
            r = json_copy(request); self._validate_request(r); kind = r["kind"]
            if kind == "describe":
                value = {"program": json_copy(self._manifest["program"]), "manifest_version": self._manifest["manifest_version"], "protocol": PROTOCOL, "wrapper_version": "0.1.1", "operation_count": len(self._operations), "separation": {"authority_grant": False, "safety_policy": False, "bitcode_verifier": False, "catalog": False, "process_tree_containment": False, "native_handler_containment": False}}
            elif kind == "operations":
                value = [json_copy({k: op[k] for k in ("operation_id", "alias", "evidence_level", "input", "side_effects") if k in op}) for op in self._operations.values()]
            elif kind == "schema":
                value = {k: "schemas/" + k + ".schema.json" for k in ("request", "response", "manifest")}
            elif kind == "version":
                value = {"protocol": PROTOCOL, "wrapper_version": "0.1.1", "manifest_version": self._manifest["manifest_version"]}
            elif kind == "status":
                states = [self._readiness(op) for op in self._operations.values()]
                value = {"ready": all(s["ready"] for s in states), "operation_count": len(states), "operations": states, "authorization_evaluated": False, "scope": "Current configuration only; not permission or a launch guarantee."}
            else:
                return self._invoke(r)
            return self._response(rid, "SUCCESS", result=value)
        except WrapperError as exc:
            return self._response(rid, "WRAPPER_ERROR", operation_id=oid, diagnostics=[diagnostic("wrapper", str(exc))])
        except Exception as exc:
            return self._response(rid, "WRAPPER_ERROR", operation_id=oid, diagnostics=[diagnostic("internal", type(exc).__name__)])

    def _invoke(self, r):
        oid = r["operation_id"]; op = self._operations[oid]; state = self._readiness(op)
        require(state["ready"], state["reason"])
        context = {"request_id": r["request_id"], "provenance": json_copy(r.get("provenance", {})), "authority_context": json_copy(r.get("authority_context", {})), "options": dict(r.get("options", {}))}
        if op["adapter"]["type"] != "native":
            return self._invoke_legacy(op, r, context)
        evidence = [{"level": "observed", "source": "native_handler", "execution_attempted": True}]
        try:
            result = json_copy(self._handlers[oid](json_copy(r["input"]), context)); object_value(result, "native result")
            outcome = result.get("wrapper_outcome")
            require(type(outcome) is str and outcome in OUTCOMES, "native handler must return an explicit valid wrapper_outcome")
            del result["wrapper_outcome"]
            return self._response(r["request_id"], outcome, operation_id=oid, result=result, evidence=evidence)
        except Exception as exc:
            message = str(exc) if isinstance(exc, WrapperError) else type(exc).__name__
            return self._response(r["request_id"], "WRAPPER_ERROR", operation_id=oid, diagnostics=[diagnostic("native_handler", message)], evidence=evidence)

    @staticmethod
    def _argument(value):
        result = value if type(value) is str else json.dumps(value, separators=(",", ":"), allow_nan=False)
        require("\0" not in result, "NUL in argv parameter")
        return result

    def _invoke_legacy(self, op, r, context):
        a = op["adapter"]; argv = [a["executable"]]; data = r["input"]
        for item in a.get("argv", []):
            if "literal" in item:
                argv.append(item["literal"]); continue
            name = item["param"]
            require(name in data or not item.get("required", False), "missing argv parameter")
            if name not in data:
                continue
            if "flag" in item:
                require(type(data[name]) is bool, "flag input must be boolean")
                if data[name]:
                    argv.append(item["flag"])
            else:
                argv.append(self._argument(data[name]))
        env = {k: os.environ[k] for k in a.get("inherit_env", []) if k in os.environ}; env.update(a.get("env", {}))
        stdin = None
        if a.get("stdin_param") in data:
            v = data[a["stdin_param"]]; stdin = (v if type(v) is str else json.dumps(v, separators=(",", ":"), allow_nan=False)).encode("utf-8")
        timeout = context["options"].get("timeout_ms", a.get("timeout_ms", DEFAULT_TIMEOUT_MS))
        maximum = a.get("max_output_bytes", DEFAULT_OUTPUT_BYTES)
        raw, reason = self._capture(argv, env, stdin, timeout, maximum)
        evidence = [{"level": "observed", "source": "legacy_cli_adapter", "execution_attempted": True}]
        diagnostics = []
        if raw["stdout_decoding_loss"] or raw["stderr_decoding_loss"]:
            diagnostics.append(diagnostic("encoding", "Display decoding replaced invalid UTF-8; retained bytes are also available as base64."))
        if reason:
            diagnostics.append(diagnostic(reason, "No complete admitted result.", timeout_ms=timeout, max_output_bytes=maximum))
            return self._response(r["request_id"], "ABORTED", operation_id=op["operation_id"], raw=raw, diagnostics=diagnostics, evidence=evidence)
        try:
            mode = a.get("stdout", "text")
            if mode == "text": result = {"stdout": raw["stdout"]}
            elif mode == "lines": result = {"lines": raw["stdout"].splitlines()}
            else:
                require(not raw["stdout_decoding_loss"], "declared JSON stdout is not UTF-8")
                require(bool(raw["stdout"].strip()), "declared JSON stdout is empty")
                result = parse_json(raw["stdout"])
            outcome = a.get("exit_map", {}).get(str(raw["exit_code"]), "SUCCESS" if raw["exit_code"] == 0 else "FAILED")
        except WrapperError as exc:
            diagnostics.append(diagnostic("normalization", str(exc)))
            return self._response(r["request_id"], "WRAPPER_ERROR", operation_id=op["operation_id"], raw=raw, diagnostics=diagnostics, evidence=evidence)
        return self._response(r["request_id"], outcome, operation_id=op["operation_id"], result=result, raw=raw, diagnostics=diagnostics, evidence=evidence)

    @staticmethod
    def _capture(argv, env, stdin, timeout, maximum):
        try:
            process = subprocess.Popen(argv, stdin=subprocess.PIPE if stdin is not None else subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env, shell=False, bufsize=0)
        except OSError as exc:
            raise WrapperError("process launch failed: " + type(exc).__name__) from exc
        capture = _Capture(maximum)
        threads = [threading.Thread(target=capture.read, args=(process.stdout, "stdout"), name="upw-stdout", daemon=True), threading.Thread(target=capture.read, args=(process.stderr, "stderr"), name="upw-stderr", daemon=True)]
        input_errors = []
        if stdin is not None:
            def send():
                try:
                    remaining = memoryview(stdin)
                    while remaining:
                        count = process.stdin.write(remaining[:65536])
                        if not count: raise OSError("short stdin write")
                        remaining = remaining[count:]
                except (OSError, ValueError): input_errors.append(True)
                finally: process.stdin.close()
            threads.append(threading.Thread(target=send, name="upw-stdin", daemon=True))
        reason = None; reaped = False; deadline = time.monotonic() + timeout / 1000
        try:
            for thread in threads: thread.start()
            while True:
                if capture.exceeded.is_set(): reason = "output_limit"; break
                if process.poll() is not None: break
                remaining = deadline - time.monotonic()
                if remaining <= 0: reason = "timeout"; break
                capture.exceeded.wait(min(0.01, remaining))
        finally:
            if process.poll() is None:
                try: process.kill()
                except OSError: pass
            try: process.wait(timeout=1.0); reaped = True
            except subprocess.TimeoutExpired: reason = reason or "termination_incomplete"
            drain_deadline = time.monotonic() + 1.0
            for thread in threads:
                if thread.ident is not None: thread.join(max(0, drain_deadline - time.monotonic()))
            complete = all(not t.is_alive() for t in threads)
            buffers, observed, errors = capture.freeze()
            for pipe in (process.stdin, process.stdout, process.stderr):
                if pipe is not None and not pipe.closed: pipe.close()
        if capture.exceeded.is_set(): reason = reason or "output_limit"
        if not complete or errors or input_errors or not reaped: reason = reason or "capture_incomplete"
        raw = {"exit_code": process.returncode, "timed_out": reason == "timeout", "output_limit_exceeded": capture.exceeded.is_set(), "output_truncated": capture.exceeded.is_set() or not complete or bool(errors), "streams_complete": complete and not errors and not capture.exceeded.is_set(), "stdin_complete": not input_errors, "process_reaped": reaped, "captured_bytes": sum(map(len, buffers.values())), "observed_bytes": observed, "max_output_bytes": maximum}
        for name, value in buffers.items():
            try: text = value.decode("utf-8"); loss = False
            except UnicodeDecodeError: text = value.decode("utf-8", errors="replace"); loss = True
            raw[name] = text; raw[name + "_decoding_loss"] = loss
            if loss: raw[name + "_base64"] = base64.b64encode(value).decode("ascii")
        return raw, reason

    @staticmethod
    def _response(request_id, outcome, *, operation_id=None, result=None, raw=None, diagnostics=None, evidence=None):
        return {"protocol": PROTOCOL, "request_id": request_id, "wrapper_outcome": outcome, "operation_id": operation_id, "result": result, "raw": raw, "diagnostics": diagnostics or [], "evidence": evidence or []}
