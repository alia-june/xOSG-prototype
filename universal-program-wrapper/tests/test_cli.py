import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from test_upw import manifest, request

ROOT = Path(__file__).resolve().parents[1]


class CLITests(unittest.TestCase):
    def invoke(self, data, text=None, args=None):
        with tempfile.TemporaryDirectory(prefix="upw-fixture-") as tmp:
            path = Path(tmp) / "manifest.json"
            path.write_text(json.dumps(data), encoding="utf-8")
            cp = subprocess.run([sys.executable, "-m", "upw.cli", *(args if args is not None else ["--manifest", str(path)])], input=text if text is not None else json.dumps(request()), capture_output=True, text=True, encoding="utf-8", cwd=ROOT, timeout=8)
        result = json.loads(cp.stdout)
        self.assertEqual(len(cp.stdout.splitlines()), 1)
        json.dumps(result, allow_nan=False)
        self.assertEqual(cp.returncode, 2 if result["wrapper_outcome"] == "WRAPPER_ERROR" else 0)
        return cp, result

    def test_cli_success_and_version(self):
        cp, result = self.invoke(manifest())
        self.assertEqual(result["wrapper_outcome"], "SUCCESS")
        self.assertEqual(cp.stderr, "")
        _, result = self.invoke(manifest(), json.dumps(request(kind="version")))
        self.assertEqual(result["result"]["wrapper_version"], "0.1.1")

    def test_cli_bad_input_and_startup(self):
        for text in ['[]', '{', '{} trailing', '{"protocol":"upw/0.1","request_id":"x","request_id":"y","kind":"describe"}', '{"value":NaN}']:
            with self.subTest(text=text):
                _, result = self.invoke(manifest(), text)
                self.assertEqual(result["wrapper_outcome"], "WRAPPER_ERROR")
        for args in [[], ["--unknown"], ["--manifest"]]:
            with self.subTest(args=args):
                cp, result = self.invoke(manifest(), args=args)
                self.assertEqual(result["wrapper_outcome"], "WRAPPER_ERROR")
                self.assertIn("startup error", cp.stderr)

    def test_cli_help_is_json(self):
        _, result = self.invoke(manifest(), args=["--help"])
        self.assertEqual(result["wrapper_outcome"], "SUCCESS")
        self.assertIn("usage", result["result"])

    def test_cli_timeout_and_overflow_are_json(self):
        for data in [manifest("partial_timeout", timeout=500), manifest("flood_stdout", maximum=1024)]:
            with self.subTest(mode=data["operations"][0]["adapter"]["argv"][1]):
                _, result = self.invoke(data)
                self.assertEqual(result["wrapper_outcome"], "ABORTED")
                self.assertTrue(result["raw"]["process_reaped"])

    def test_cli_invalid_encoding_and_bad_json_preserve_raw(self):
        for mode in ["encoding", "invalid_json"]:
            _, result = self.invoke(manifest(mode))
            self.assertEqual(result["wrapper_outcome"], "WRAPPER_ERROR")
            self.assertIsNotNone(result["raw"])
            if mode == "encoding": self.assertIn("stdout_base64", result["raw"])
            else: self.assertEqual(result["raw"]["exit_code"], 7)

    def test_cli_manifest_failure_retains_request_id(self):
        _, result = self.invoke({"manifest_version": "wrong"})
        self.assertEqual(result["request_id"], "R-test")
        self.assertEqual(result["wrapper_outcome"], "WRAPPER_ERROR")


if __name__ == "__main__":
    unittest.main()
