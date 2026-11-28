"""Static/package contract checks. Does not launch any wrapped program."""
import ast
import json
from pathlib import Path
import sys
import tomllib

from upw.core import UniversalProgramWrapper, parse_json

ROOT = Path(__file__).resolve().parent


def main():
    required = ["README.md", "CANON.md", "ARCHITECTURE.md", "SPEC.md", "PUBLICATION_NOTES.md", "REPAIR_VALIDATION.md", "upw/core.py", "upw/cli.py", "tests/test_upw.py", "tests/test_cli.py", "tests/fixtures/child.py", "schemas/manifest.schema.json", "schemas/request.schema.json", "schemas/response.schema.json"]
    errors = ["missing: " + path for path in required if not (ROOT / path).is_file()]
    for path in sorted(ROOT.rglob("*.py")):
        if "__pycache__" in path.parts:
            continue
        try:
            ast.parse(path.read_text(encoding="utf-8"), filename=path.name)
        except (SyntaxError, UnicodeError) as exc:
            errors.append("Python syntax: " + path.name + ": " + type(exc).__name__)
    documents = {}
    for directory in ["schemas", "examples"]:
        for path in sorted((ROOT / directory).glob("*.json")):
            try:
                documents[path.relative_to(ROOT).as_posix()] = parse_json(path.read_text(encoding="utf-8"))
            except Exception as exc:
                errors.append("JSON: " + path.name + ": " + type(exc).__name__)
    try:
        version = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["project"]["version"]
        assert version == "0.1.1"
        manifest = documents["examples/python_manifest.json"]
        # Keep the supplied example file unchanged. Substitute only in memory
        # because an exact path is host-specific and the example is a placeholder.
        manifest = json.loads(json.dumps(manifest))
        manifest["operations"][0]["adapter"]["executable"] = str(Path(sys.executable).resolve())
        wrapper = UniversalProgramWrapper(manifest)
        for path in ["examples/request_describe.json", "examples/request_invoke.json"]:
            wrapper._validate_request(documents[path])
        request = documents["schemas/request.schema.json"]
        assert request["properties"]["options"]["additionalProperties"] is False
        assert request["properties"]["options"]["properties"]["timeout_ms"]["maximum"] == 3600000
        adapters = documents["schemas/manifest.schema.json"]["properties"]["operations"]["items"]["properties"]["adapter"]["oneOf"]
        legacy = next(a for a in adapters if a["properties"]["type"]["const"] == "legacy_cli")
        assert legacy["properties"]["max_output_bytes"]["maximum"] == 16777216
        assert legacy["properties"]["max_output_bytes"]["default"] == 1048576
    except Exception as exc:
        errors.append("contract consistency: " + type(exc).__name__)
    if errors:
        print("VALIDATION FAILED")
        for error in errors:
            print(error)
        return 1
    print("VALIDATION PASSED: source syntax, strict JSON, TOML version, example contracts and selected schema/runtime limit alignment")
    print("No invocation performed. This is not a generic JSON Schema validator, runtime test suite or containment certification.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
