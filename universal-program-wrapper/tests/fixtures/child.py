"""Fixed synthetic subprocess fixture. No network or persistent file writes."""
import json
import os
import sys
import time

mode = sys.argv[1]
try:
    if mode == "echo":
        print(json.dumps({"argv": sys.argv[2:]}))
    elif mode == "raw":
        os.write(1, b"raw stdout\n"); os.write(2, b"raw stderr\n")
        raise SystemExit(int(sys.argv[2]) if len(sys.argv) > 2 else 0)
    elif mode == "json":
        print('{"value":17}')
    elif mode == "invalid_json":
        os.write(1, b"{broken"); os.write(2, b"parse evidence")
        raise SystemExit(7)
    elif mode == "empty":
        pass
    elif mode == "null_json":
        print("null")
    elif mode == "encoding":
        os.write(1, b"\xff\xfe"); os.write(2, b"\x80")
    elif mode == "partial_timeout":
        os.write(1, b"before-timeout\n"); os.write(2, b"before-error\n")
        time.sleep(3)
    elif mode in ("flood_stdout", "flood_stderr", "flood_both"):
        count = int(sys.argv[2]) if len(sys.argv) > 2 else 2097152
        for i in range(0, count, 256):
            stream = 2 if mode == "flood_stderr" or (mode == "flood_both" and i % 512) else 1
            os.write(stream, b"x" * min(256, count - i))
    elif mode == "stdin":
        data = sys.stdin.buffer.read()
        print(json.dumps({"stdin": data.decode("utf-8")}))
    elif mode == "ignore_stdin":
        time.sleep(3)
    elif mode == "env":
        print(json.dumps({k: os.environ.get(k) for k in ("UPW_TEST_INHERITED", "UPW_TEST_BLOCKED", "UPW_TEST_STATIC")}))
    else:
        raise SystemExit(23)
except BrokenPipeError:
    raise SystemExit(0)
