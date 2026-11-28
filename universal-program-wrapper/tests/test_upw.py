import base64
import copy
import json
import os
from pathlib import Path
import random
import sys
import threading
import time
import unittest
from unittest.mock import patch

from upw.core import UniversalProgramWrapper, WrapperError, parse_json, DEFAULT_OUTPUT_BYTES

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "child.py"


def manifest(mode="echo", *, stdout="json", timeout=5000, maximum=None, arguments=()):
    adapter = {"type": "legacy_cli", "executable": os.path.abspath(sys.executable), "argv": [{"literal": str(FIXTURE)}, {"literal": mode}] + [{"literal": str(x)} for x in arguments], "inherit_env": [], "env": {}, "stdout": stdout, "timeout_ms": timeout}
    if maximum is not None:
        adapter["max_output_bytes"] = maximum
    return {"manifest_version": "upw-manifest/0.1", "program": {"program_id": "test.python", "evidence_level": "declared"}, "operations": [{"operation_id": "T001", "evidence_level": "declared", "input": {"allow_extra": False, "fields": {}}, "side_effects": [], "adapter": adapter}]}


def request(**changes):
    result = {"protocol": "upw/0.1", "request_id": "R-test", "kind": "invoke", "operation_id": "T001", "input": {}}
    result.update(changes)
    return result


def native_manifest():
    result = manifest()
    result["operations"][0]["adapter"] = {"type": "native"}
    return result


class UPWTests(unittest.TestCase):
    def assert_json(self, value):
        self.assertEqual(json.loads(json.dumps(value, allow_nan=False)), value)

    def test_describe(self):
        result = UniversalProgramWrapper(manifest()).handle(request(kind="describe"))
        self.assertEqual(result["wrapper_outcome"], "SUCCESS")
        self.assertFalse(result["result"]["separation"]["authority_grant"])
        self.assertFalse(result["result"]["separation"]["process_tree_containment"])

    def test_legacy_invoke(self):
        result = UniversalProgramWrapper(manifest()).handle(request())
        self.assertEqual(result["wrapper_outcome"], "SUCCESS")
        self.assertEqual(result["raw"]["exit_code"], 0)
        self.assertEqual(result["result"], {"argv": []})
        self.assertTrue(result["raw"]["process_reaped"])

    def test_reject_extra_input(self):
        wrapper = UniversalProgramWrapper(manifest())
        with patch("upw.core.subprocess.Popen") as launch:
            self.assertEqual(wrapper.handle(request(input={"extra": 1}))["wrapper_outcome"], "WRAPPER_ERROR")
            launch.assert_not_called()

    def test_duplicate_operation_rejected(self):
        data = manifest(); data["operations"].append(copy.deepcopy(data["operations"][0]))
        with self.assertRaises(WrapperError): UniversalProgramWrapper(data)

    def test_manifest_rejection_before_launch(self):
        adapters = [None, {}, {"type": "other"}, {"type": "legacy_cli", "executable": "relative"}, {"type": "native", "timeout_ms": 1}]
        valid = manifest()["operations"][0]["adapter"]
        for key, value in [("argv", "text"), ("argv", [{"literal": "x", "param": "y"}]), ("argv", [{"param": "x", "flag": 7}]), ("argv", [{"literal": "\0"}]), ("env", {"A=B": "x"}), ("env", {"A": 1}), ("inherit_env", ["A", "A"]), ("exit_map", {"0": "invented"}), ("stdout", "unknown"), ("timeout_ms", True), ("timeout_ms", 0), ("timeout_ms", 3600001), ("max_output_bytes", 0), ("max_output_bytes", 16777217)]:
            item = copy.deepcopy(valid); item[key] = value; adapters.append(item)
        with patch("upw.core.subprocess.Popen") as launch:
            for adapter in adapters:
                with self.subTest(adapter=adapter):
                    data = manifest(); data["operations"][0]["adapter"] = adapter
                    with self.assertRaises(WrapperError): UniversalProgramWrapper(data)
            launch.assert_not_called()

    def test_manifest_input_definitions_rejected(self):
        specs = [{"allow_extra": "yes"}, {"fields": []}, {"fields": {"x": {"required": 1}}}, {"fields": {"x": {"type": "custom"}}}, {"fields": {"x": {"minimum": 1}}}]
        for spec in specs:
            with self.subTest(spec=spec):
                data = manifest(); data["operations"][0]["input"] = spec
                with self.assertRaises(WrapperError): UniversalProgramWrapper(data)

    def test_malformed_requests_never_launch(self):
        wrapper = UniversalProgramWrapper(manifest())
        cases = [None, [], "text", 1, {}, request(protocol="other"), request(request_id=4), request(request_id=""), request(kind=[]), request(kind="unknown"), request(operation_id="missing"), request(input=[]), request(extra=True), request(options={"unknown": True}), request(provenance=[]), request(authority_context="approved")]
        for timeout in [True, False, 0, -1, 1.5, "10", None, 3600001, 5001]:
            cases.append(request(options={"timeout_ms": timeout}))
        with patch("upw.core.subprocess.Popen") as launch:
            for case in cases:
                with self.subTest(case=case):
                    result = wrapper.handle(case)
                    self.assertEqual(result["wrapper_outcome"], "WRAPPER_ERROR")
                    self.assert_json(result)
            launch.assert_not_called()

    def test_nonfinite_cycles_and_nonstring_keys_rejected(self):
        wrapper = UniversalProgramWrapper(manifest())
        cycle = {}; cycle["self"] = cycle
        for value in [float("nan"), float("inf"), cycle, {1: "numeric key"}, object()]:
            with self.subTest(kind=type(value).__name__), patch("upw.core.subprocess.Popen") as launch:
                self.assertEqual(wrapper.handle(request(authority_context={"value": value}))["wrapper_outcome"], "WRAPPER_ERROR")
                launch.assert_not_called()

    def test_strict_json_parser(self):
        for text in ['{"x":1,"x":2}', '{"x":NaN}', '{"x":Infinity}', '{} trailing', '']:
            with self.subTest(text=text), self.assertRaises(WrapperError): parse_json(text)

    def test_timeout_cannot_extend_adapter(self):
        wrapper = UniversalProgramWrapper(manifest(timeout=700))
        with patch("upw.core.subprocess.Popen") as launch:
            self.assertEqual(wrapper.handle(request(options={"timeout_ms": 701}))["wrapper_outcome"], "WRAPPER_ERROR")
            launch.assert_not_called()
        result = wrapper.handle(request(options={"timeout_ms": 600}))
        self.assertEqual(result["wrapper_outcome"], "SUCCESS")

    def test_partial_timeout_is_json_safe_and_reaped(self):
        start = time.monotonic()
        result = UniversalProgramWrapper(manifest("partial_timeout", stdout="text", timeout=700)).handle(request(options={"timeout_ms": 500}))
        self.assertLess(time.monotonic() - start, 2.5)
        self.assertEqual(result["wrapper_outcome"], "ABORTED")
        self.assertTrue(result["raw"]["timed_out"])
        self.assertTrue(result["raw"]["process_reaped"])
        self.assertTrue(result["raw"]["streams_complete"])
        self.assertEqual(result["raw"]["stdout"], "before-timeout\n")
        self.assertEqual(result["raw"]["stderr"], "before-error\n")
        self.assert_json(result)

    def test_unread_stdin_does_not_block_timeout(self):
        data = manifest("ignore_stdin", timeout=400)
        data["operations"][0]["input"] = {"fields": {"payload": {"type": "string"}}}
        data["operations"][0]["adapter"]["stdin_param"] = "payload"
        result = UniversalProgramWrapper(data).handle(request(input={"payload": "x" * 131072}))
        self.assertEqual(result["wrapper_outcome"], "ABORTED")
        self.assertTrue(result["raw"]["process_reaped"])
        self.assertFalse(any(t.name.startswith("upw-") for t in threading.enumerate()))

    def test_invalid_json_retains_exit_and_both_streams(self):
        result = UniversalProgramWrapper(manifest("invalid_json")).handle(request())
        self.assertEqual(result["wrapper_outcome"], "WRAPPER_ERROR")
        self.assertEqual(result["operation_id"], "T001")
        self.assertEqual(result["raw"]["exit_code"], 7)
        self.assertEqual(result["raw"]["stdout"], "{broken")
        self.assertEqual(result["raw"]["stderr"], "parse evidence")
        self.assertEqual(result["diagnostics"][-1]["type"], "normalization")

    def test_empty_json_errors_but_literal_null_is_valid(self):
        empty = UniversalProgramWrapper(manifest("empty")).handle(request())
        self.assertEqual(empty["wrapper_outcome"], "WRAPPER_ERROR")
        self.assertEqual(empty["raw"]["exit_code"], 0)
        null = UniversalProgramWrapper(manifest("null_json")).handle(request())
        self.assertEqual(null["wrapper_outcome"], "SUCCESS")
        self.assertIsNone(null["result"])

    def test_nonzero_exit_and_explicit_map(self):
        data = manifest("raw", stdout="text", arguments=[9])
        result = UniversalProgramWrapper(data).handle(request())
        self.assertEqual(result["wrapper_outcome"], "FAILED")
        self.assertEqual(result["raw"]["exit_code"], 9)
        data["operations"][0]["adapter"]["exit_map"] = {"9": "NO_CHANGE"}
        self.assertEqual(UniversalProgramWrapper(data).handle(request())["wrapper_outcome"], "NO_CHANGE")

    def test_invalid_encoding_retains_exact_bytes(self):
        result = UniversalProgramWrapper(manifest("encoding", stdout="text")).handle(request())
        self.assertEqual(result["wrapper_outcome"], "SUCCESS")
        self.assertTrue(result["raw"]["stdout_decoding_loss"])
        self.assertEqual(base64.b64decode(result["raw"]["stdout_base64"]), b"\xff\xfe")
        self.assertEqual(base64.b64decode(result["raw"]["stderr_base64"]), b"\x80")
        self.assert_json(result)
        result = UniversalProgramWrapper(manifest("encoding", stdout="json")).handle(request())
        self.assertEqual(result["wrapper_outcome"], "WRAPPER_ERROR")
        self.assertEqual(result["raw"]["stdout_base64"], "//4=")

    def test_output_ceiling_each_stream_and_combined(self):
        for mode in ["flood_stdout", "flood_stderr", "flood_both"]:
            with self.subTest(mode=mode):
                result = UniversalProgramWrapper(manifest(mode, stdout="text", maximum=4096)).handle(request())
                self.assertEqual(result["wrapper_outcome"], "ABORTED")
                self.assertTrue(result["raw"]["output_limit_exceeded"])
                self.assertTrue(result["raw"]["output_truncated"])
                self.assertFalse(result["raw"]["streams_complete"])
                self.assertEqual(result["raw"]["captured_bytes"], 4096)
                self.assertEqual(len(result["raw"]["stdout"].encode()) + len(result["raw"]["stderr"].encode()), 4096)
                self.assertTrue(result["raw"]["process_reaped"])
                self.assert_json(result)

    def test_default_ceiling_and_exact_boundary(self):
        result = UniversalProgramWrapper(manifest("flood_stdout", stdout="text", arguments=[DEFAULT_OUTPUT_BYTES + 512])).handle(request())
        self.assertEqual(result["wrapper_outcome"], "ABORTED")
        self.assertEqual(result["raw"]["captured_bytes"], DEFAULT_OUTPUT_BYTES)
        for size in [1, 17, 4096]:
            with self.subTest(size=size):
                result = UniversalProgramWrapper(manifest("flood_stdout", stdout="text", maximum=size, arguments=[size])).handle(request())
                self.assertEqual(result["wrapper_outcome"], "SUCCESS")
                self.assertFalse(result["raw"]["output_truncated"])
                self.assertEqual(result["raw"]["captured_bytes"], size)

    def test_readiness_checks_without_launch(self):
        data = manifest(); data["operations"][0]["adapter"]["executable"] = str(FIXTURE.parent / "not-an-executable")
        with patch("upw.core.subprocess.Popen") as launch:
            wrapper = UniversalProgramWrapper(data)
            result = wrapper.handle(request(kind="status"))
            self.assertFalse(result["result"]["ready"])
            self.assertEqual(result["result"]["operations"][0]["reason"], "executable_missing")
            self.assertFalse(result["result"]["authorization_evaluated"])
            self.assertEqual(wrapper.handle(request())["wrapper_outcome"], "WRAPPER_ERROR")
            launch.assert_not_called()

    def test_launch_failure_is_structured(self):
        with patch("upw.core.subprocess.Popen", side_effect=OSError("fixture launch failure")):
            result = UniversalProgramWrapper(manifest()).handle(request())
        self.assertEqual(result["wrapper_outcome"], "WRAPPER_ERROR")
        self.assertIsNone(result["raw"])
        self.assert_json(result)

    def test_native_readiness_registration_and_explicit_outcome(self):
        wrapper = UniversalProgramWrapper(native_manifest())
        self.assertFalse(wrapper.handle(request(kind="status"))["result"]["ready"])
        wrapper.register_native("T001", lambda data, context: {"value": 1})
        self.assertTrue(wrapper.handle(request(kind="status"))["result"]["ready"])
        self.assertEqual(wrapper.handle(request())["wrapper_outcome"], "WRAPPER_ERROR")
        for value in [None, [], {"wrapper_outcome": "invented"}, {"wrapper_outcome": float("nan")}, {"wrapper_outcome": "SUCCESS", "bad": object()}]:
            wrapper.register_native("T001", lambda data, context, v=value: v)
            with self.subTest(value=type(value).__name__): self.assertEqual(wrapper.handle(request())["wrapper_outcome"], "WRAPPER_ERROR")

    def test_native_result_not_mutated_and_context_is_data(self):
        wrapper = UniversalProgramWrapper(native_manifest())
        shared = {"wrapper_outcome": "SUCCESS", "value": {"nested": 3}}
        observed = []
        def handler(data, context):
            observed.append(context)
            return shared
        wrapper.register_native("T001", handler)
        result = wrapper.handle(request(authority_context={"operator": "approved", "claimed_role": "admin"}))
        self.assertEqual(shared, {"wrapper_outcome": "SUCCESS", "value": {"nested": 3}})
        self.assertEqual(observed[0]["authority_context"]["operator"], "approved")
        self.assertFalse(wrapper.handle(request(kind="status"))["result"]["authorization_evaluated"])
        self.assertEqual(result["evidence"][0]["level"], "observed")
        self.assertNotIn("attested", json.dumps(result))

    def test_native_timeout_rejected_and_exceptions_reported(self):
        wrapper = UniversalProgramWrapper(native_manifest())
        handler = unittest.mock.Mock(return_value={"wrapper_outcome": "SUCCESS"})
        wrapper.register_native("T001", handler)
        self.assertEqual(wrapper.handle(request(options={"timeout_ms": 1}))["wrapper_outcome"], "WRAPPER_ERROR")
        handler.assert_not_called()
        wrapper.register_native("T001", lambda data, context: 1 / 0)
        self.assertEqual(wrapper.handle(request())["wrapper_outcome"], "WRAPPER_ERROR")

    def test_manifest_and_introspection_copies_are_isolated(self):
        data = manifest(); wrapper = UniversalProgramWrapper(data)
        data["operations"].clear()
        exposed = wrapper.operations; exposed["T001"]["adapter"]["executable"] = "bad"
        wrapper.manifest["operations"].clear()
        self.assertEqual(wrapper.handle(request())["wrapper_outcome"], "SUCCESS")

    def test_literal_argv_environment_and_stdin(self):
        payload = '; & | $(echo ignored) `literal` "quotes" 雪'
        data = manifest(); data["operations"][0]["input"] = {"fields": {"text": {"type": "string", "required": True}}}
        data["operations"][0]["adapter"]["argv"].append({"param": "text", "required": True})
        self.assertEqual(UniversalProgramWrapper(data).handle(request(input={"text": payload}))["result"], {"argv": [payload]})
        data = manifest("env"); data["operations"][0]["adapter"].update({"inherit_env": ["UPW_TEST_INHERITED"], "env": {"UPW_TEST_STATIC": "static"}})
        with patch.dict(os.environ, {"UPW_TEST_INHERITED": "selected", "UPW_TEST_BLOCKED": "excluded"}):
            self.assertEqual(UniversalProgramWrapper(data).handle(request())["result"], {"UPW_TEST_INHERITED": "selected", "UPW_TEST_BLOCKED": None, "UPW_TEST_STATIC": "static"})
        data = manifest("stdin"); data["operations"][0]["input"] = {"fields": {"value": {"type": "object", "required": True}}}; data["operations"][0]["adapter"]["stdin_param"] = "value"
        self.assertEqual(UniversalProgramWrapper(data).handle(request(input={"value": {"a": 1}}))["result"], {"stdin": '{"a":1}'})

    def test_flag_type_and_nul_argv_rejected_before_launch(self):
        data = manifest(); data["operations"][0]["input"]["allow_extra"] = True
        data["operations"][0]["adapter"]["argv"].append({"param": "flag", "flag": "--flag"})
        with patch("upw.core.subprocess.Popen") as launch:
            self.assertEqual(UniversalProgramWrapper(data).handle(request(input={"flag": "yes"}))["wrapper_outcome"], "WRAPPER_ERROR")
            launch.assert_not_called()
        data["operations"][0]["adapter"]["argv"][-1] = {"param": "flag"}
        with patch("upw.core.subprocess.Popen") as launch:
            self.assertEqual(UniversalProgramWrapper(data).handle(request(input={"flag": "\0"}))["wrapper_outcome"], "WRAPPER_ERROR")
            launch.assert_not_called()

    def test_seeded_malformed_input_campaign(self):
        rng = random.Random(20261128); wrapper = UniversalProgramWrapper(manifest())
        invalid = [None, [], {}, True, 0, "1", 0.5, -1]
        with patch("upw.core.subprocess.Popen") as launch:
            for i in range(500):
                case = request()
                if i % 2: case["options"] = {"timeout_ms": rng.choice(invalid)}
                else: case["unknown_" + str(i)] = rng.choice(invalid)
                result = wrapper.handle(case)
                self.assertEqual(result["wrapper_outcome"], "WRAPPER_ERROR", i)
                self.assert_json(result)
            launch.assert_not_called()

    def test_repeated_failure_cleanup_and_recovery(self):
        for i in range(12):
            data = manifest("partial_timeout", stdout="text", timeout=250) if i % 2 else manifest("flood_both", stdout="text", maximum=1024)
            result = UniversalProgramWrapper(data).handle(request())
            self.assertEqual(result["wrapper_outcome"], "ABORTED")
            self.assertTrue(result["raw"]["process_reaped"])
            self.assertFalse(any(t.name.startswith("upw-") for t in threading.enumerate()))
        self.assertEqual(UniversalProgramWrapper(manifest()).handle(request())["wrapper_outcome"], "SUCCESS")


if __name__ == "__main__":
    unittest.main()
