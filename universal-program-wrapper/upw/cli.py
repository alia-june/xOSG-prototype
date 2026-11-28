from __future__ import annotations

import argparse
import json
import sys
from .core import PROTOCOL, UniversalProgramWrapper, WrapperError, parse_json


class _Parser(argparse.ArgumentParser):
    def error(self, message):
        raise WrapperError(message)


def main(argv=None):
    request_id = ""
    try:
        parser = _Parser(add_help=False)
        parser.add_argument("--manifest")
        parser.add_argument("--help", action="store_true")
        args = parser.parse_args(argv)
        if args.help:
            response = UniversalProgramWrapper._response("", "SUCCESS", result={"usage": "upw --manifest MANIFEST < request.json", "protocol": PROTOCOL, "wrapper_version": "0.1.1"})
        else:
            if not args.manifest: raise WrapperError("--manifest is required")
            request = parse_json(sys.stdin.read())
            if type(request) is dict and type(request.get("request_id")) is str: request_id = request["request_id"]
            response = UniversalProgramWrapper.from_file(args.manifest).handle(request)
        encoded = json.dumps(response, separators=(",", ":"), ensure_ascii=True, allow_nan=False)
    except Exception as exc:
        message = str(exc)[:2048] if isinstance(exc, WrapperError) else type(exc).__name__
        response = UniversalProgramWrapper._response(request_id, "WRAPPER_ERROR", diagnostics=[{"type": "startup", "message": message}])
        encoded = json.dumps(response, separators=(",", ":"), ensure_ascii=True, allow_nan=False)
        print("UPW startup error: " + message, file=sys.stderr)
    sys.stdout.write(encoded + "\n")
    return 2 if response["wrapper_outcome"] == "WRAPPER_ERROR" else 0


if __name__ == "__main__":
    raise SystemExit(main())
