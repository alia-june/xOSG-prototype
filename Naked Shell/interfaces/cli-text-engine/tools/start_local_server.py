from __future__ import annotations

import argparse
import re
import json
import http.server
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path
from typing import Any
from urllib.parse import urlparse, unquote


DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8000
MAX_JSON_BODY_BYTES = 64 * 1024
PROJECT_ROOT = Path(__file__).resolve().parent.parent
CONTROL_COMMAND_PATH = "/__server__/command"
CONTROL_STATUS_PATH = "/__server__/status"


class ReusableThreadingHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        self.slots = threading.BoundedSemaphore(24)
        super().__init__(*args, **kwargs)

    def process_request(self, request: Any, client_address: Any) -> None:
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.slots.release()
            raise

    def process_request_thread(self, request: Any, client_address: Any) -> None:
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


class ServerRuntime:
    def __init__(self, root: Path, host: str, port: int, open_mode: str, log_requests: bool, control_api_enabled: bool) -> None:
        self.root = root.resolve()
        self.host = host
        self.port = port
        self.open_mode = open_mode
        self.log_requests = log_requests
        self.control_api_enabled = control_api_enabled
        self.started_at = time.time()
        self.request_count = 0
        self.server: ReusableThreadingHTTPServer | None = None
        self.lock = threading.Lock()
        self.stopping = threading.Event()

    def increment_request_count(self) -> int:
        with self.lock:
            self.request_count += 1
            return self.request_count

    def url(self) -> str:
        return f"http://{self.host}:{self.port}/index.html"

    def status_payload(self) -> dict[str, Any]:
        return {
            "url": self.url(),
            "host": self.host,
            "port": self.port,
            "root": str(self.root),
            "openMode": self.open_mode,
            "controlApiEnabled": self.control_api_enabled,
            "requestCount": self.request_count,
            "startedAt": iso_from_timestamp(self.started_at),
            "uptimeSeconds": max(0, round(time.time() - self.started_at, 3)),
            "python": sys.version.split()[0],
            "platform": sys.platform,
        }

    def open_viewer(self, mode: str | None = None) -> str:
        requested_mode = normalize_open_mode(self.open_mode if mode is None else mode)

        if requested_mode == "none":
            return "open-disabled"

        if requested_mode == "edge-app" and open_edge_app_window(self.url()):
            return "edge-app"

        return "browser" if webbrowser.open(self.url()) else "open-failed"

    def request_shutdown(self, delay_seconds: float = 0.25) -> None:
        with self.lock:
            if self.stopping.is_set(): return
            self.stopping.set()
        def delayed_shutdown() -> None:
            time.sleep(delay_seconds)
            if self.server is not None:
                self.server.shutdown()

        threading.Thread(target=delayed_shutdown, daemon=True).start()


def make_handler(runtime: ServerRuntime) -> type[http.server.SimpleHTTPRequestHandler]:
    class ControlStaticHandler(http.server.SimpleHTTPRequestHandler):
        server_version = "CliTextControlServer/1.1"
        def setup(self) -> None:
            self.request.settimeout(5)
            super().setup()

        def allowed_host(self) -> bool:
            return self.headers.get_all("Host", []) == [f"{runtime.host}:{runtime.port}"]

        def authorized_control(self) -> bool:
            return (self.allowed_host() and self.headers.get("Origin") == f"http://{runtime.host}:{runtime.port}"
                    and self.headers.get("X-CLI-Control") == "1"
                    and self.headers.get("Sec-Fetch-Site", "same-origin") == "same-origin")

        def allowed_static(self) -> bool:
            if not self.allowed_host(): return False
            path = unquote(urlparse(self.path).path)
            if path == "/": path = "/index.html"
            if not re.fullmatch(r"/(?:index\.html|(?:js|css)/[A-Za-z0-9_./-]+\.(?:js|json|css))", path): return False
            if any(part in {"", ".", ".."} for part in path[1:].split("/")): return False
            target = runtime.root / path[1:]
            try:
                return target.is_file() and target.resolve().is_relative_to(runtime.root / (path.split("/")[1] if path != "/index.html" else "")) and target.resolve() == target
            except (OSError, ValueError): return False

        def do_HEAD(self) -> None:
            if not self.allowed_static(): self.send_error(404); return
            super().do_HEAD()


        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, directory=str(runtime.root), **kwargs)

        def log_message(self, format: str, *args: object) -> None:
            if runtime.log_requests:
                super().log_message(format, *args)

        def end_headers(self) -> None:
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            super().end_headers()

        def do_GET(self) -> None:
            runtime.increment_request_count()
            parsed_path = urlparse(self.path)

            if parsed_path.path == CONTROL_STATUS_PATH:
                # State and control use the same protected POST surface.
                self.send_error(405)
                return

            if parsed_path.path.startswith("/__server__/"):
                self.send_error(404)
                return

            if not self.allowed_static(): self.send_error(404); return
            super().do_GET()

        def do_POST(self) -> None:
            runtime.increment_request_count()
            parsed_path = urlparse(self.path)

            if parsed_path.path != CONTROL_COMMAND_PATH:
                self.send_error(404)
                return

            if not self.authorized_control():
                self.send_error(403)
                return
            if not runtime.control_api_enabled:
                self.send_json_response(403, build_error(runtime, "control-api-disabled", "Server control API is disabled."))
                return

            request_payload = self.read_json_request()
            if request_payload["error"]:
                self.send_json_response(request_payload["status"], build_error(runtime, request_payload["error"], request_payload["message"]))
                return

            try:
                response_status, response_payload = execute_control_command(runtime, request_payload["data"])
            except (ValueError, TypeError, OSError):
                response_status, response_payload = 400, build_error(runtime, "invalid-command", "Invalid command or viewer mode.")
            self.send_json_response(response_status, response_payload)

            if response_payload.get("command") == "shutdown" and response_payload.get("ok") is True:
                runtime.request_shutdown()

        def read_json_request(self) -> dict[str, Any]:
            content_type = self.headers.get("Content-Type", "")
            if content_type.split(";", 1)[0].strip().lower() != "application/json":
                return {
                    "error": "unsupported-content-type",
                    "status": 415,
                    "message": "Server control commands must use Content-Type: application/json.",
                    "data": None,
                }

            try:
                lengths = self.headers.get_all("Content-Length", [])
                if len(lengths) != 1 or self.headers.get("Transfer-Encoding") or not re.fullmatch(r"[0-9]{1,10}", lengths[0]): raise ValueError()
                content_length = int(lengths[0])
            except ValueError:
                return {
                    "error": "invalid-content-length",
                    "status": 400,
                    "message": "Content-Length must be an integer.",
                    "data": None,
                }

            if content_length <= 0:
                return {
                    "error": "empty-json-body",
                    "status": 400,
                    "message": "JSON body is required.",
                    "data": None,
                }

            if content_length > MAX_JSON_BODY_BYTES:
                return {
                    "error": "json-body-too-large",
                    "status": 413,
                    "message": f"JSON body exceeds {MAX_JSON_BODY_BYTES} bytes.",
                    "data": None,
                }

            try:
                raw_body = self.rfile.read(content_length)
                if len(raw_body) != content_length: raise ValueError()
            except (OSError, ValueError):
                return {"error": "incomplete-body", "status": 400, "message": "Incomplete JSON body.", "data": None}

            try:
                decoded_body = raw_body.decode("utf-8")
            except UnicodeDecodeError:
                return {
                    "error": "invalid-utf8",
                    "status": 400,
                    "message": "JSON body must be valid UTF-8.",
                    "data": None,
                }

            try:
                parsed = json.loads(decoded_body, parse_constant=lambda x: (_ for _ in ()).throw(ValueError(x)))
            except (ValueError, RecursionError) as error:
                return {
                    "error": "invalid-json",
                    "status": 400,
                    "message": "JSON parse failed.",
                    "data": None,
                }

            if not isinstance(parsed, dict):
                return {
                    "error": "json-root-not-object",
                    "status": 400,
                    "message": "JSON command root must be an object.",
                    "data": None,
                }

            return {
                "error": None,
                "status": 200,
                "message": "ok",
                "data": parsed,
            }

        def send_json_response(self, status_code: int, payload: dict[str, Any]) -> None:
            encoded = json.dumps(payload, indent=2, sort_keys=True).encode("utf-8")
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(encoded)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(encoded)

    return ControlStaticHandler


def execute_control_command(runtime: ServerRuntime, data: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    command = normalize_command(data.get("command"))
    request_id = data.get("requestId") if isinstance(data.get("requestId"), str) else None
    payload = data.get("payload") if isinstance(data.get("payload"), dict) else {}

    if command == "status":
        return 200, build_response(runtime, command, request_id, "Server control API is online.")

    if command == "open":
        opened_mode = runtime.open_viewer(payload.get("mode") if isinstance(payload, dict) else None)
        response = build_response(runtime, command, request_id, f"Viewer open request handled by mode: {opened_mode}.")
        response["openedMode"] = opened_mode
        if opened_mode == "open-failed":
            return 503, build_error(runtime, "open-failed", "No viewer opened.", request_id, command)
        return 200, response

    if command in {"shutdown", "stop"}:
        response = build_response(runtime, "shutdown", request_id, "Server shutdown accepted. The web page will lose connection shortly.")
        response["shutdownScheduled"] = True
        return 200, response

    if command == "echo":
        response = build_response(runtime, command, request_id, "Echo command returned payload.")
        response["echo"] = payload
        return 200, response

    return 400, build_error(runtime, "unknown-command", f"Unsupported server command: {command}.", request_id=request_id, command=command)


def build_response(runtime: ServerRuntime, command: str, request_id: str | None, message: str) -> dict[str, Any]:
    return {
        "ok": True,
        "command": command,
        "requestId": request_id,
        "message": message,
        "receivedAt": iso_from_timestamp(time.time()),
        "server": runtime.status_payload(),
    }


def build_error(runtime: ServerRuntime, error: str, message: str, request_id: str | None = None, command: str = "error") -> dict[str, Any]:
    return {
        "ok": False,
        "command": command,
        "requestId": request_id,
        "error": error,
        "message": message,
        "receivedAt": iso_from_timestamp(time.time()),
        "server": runtime.status_payload(),
    }


def normalize_command(value: object) -> str:
    if not isinstance(value, str) or not value.strip(): raise ValueError("command required")
    return value.strip().lower()


def normalize_open_mode(value: str) -> str:
    if isinstance(value, str) and value in {"none", "browser", "edge-app"}:
        return value
    raise ValueError("invalid open mode")


def iso_from_timestamp(timestamp: float) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(timestamp))


def open_edge_app_window(url: str) -> bool:
    edge_candidates = [
        Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
        Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
    ]

    for edge_path in edge_candidates:
        if edge_path.exists():
            subprocess.Popen(
                [str(edge_path), f"--app={url}", "--new-window"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return True

    return False


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Serve the CLI Text Engine and expose a local JSON server-control API.")
    parser.add_argument("--host", default=DEFAULT_HOST, help="Host/interface to bind. Default: 127.0.0.1")
    parser.add_argument("--port", default=DEFAULT_PORT, type=int, help="Port to bind. Use 0 for an ephemeral port. Default: 8000")
    parser.add_argument("--root", default=str(PROJECT_ROOT), help="Project root to serve. Default: repository/project root")
    parser.add_argument("--open", choices=["none", "browser", "edge-app"], default="edge-app", help="Viewer opening mode after startup. Default: edge-app")
    parser.add_argument("--log-requests", action="store_true", help="Print HTTP request logs.")
    parser.add_argument("--no-control-api", action="store_true", help="Disable the JSON server-control API.")
    parser.add_argument("--no-control-prompt", action="store_true", help="Disable the interactive server> prompt.")
    return parser.parse_args()


def run_control_prompt(runtime: ServerRuntime) -> None:
    print("Type 'help' for server commands.")

    while runtime.server is not None:
        try:
            line = input("server> ").strip().lower()
        except (EOFError, KeyboardInterrupt):
            print()
            runtime.request_shutdown(delay_seconds=0)
            return

        if not line:
            continue

        if line in {"help", "?"}:
            print("Commands: help, status, url, open, stop")
        elif line == "status":
            print(json.dumps(runtime.status_payload(), indent=2, sort_keys=True))
        elif line == "url":
            print(runtime.url())
        elif line == "open":
            print(f"opened: {runtime.open_viewer()}")
        elif line in {"stop", "shutdown", "exit", "quit"}:
            runtime.request_shutdown(delay_seconds=0)
            return
        else:
            print(f"Unknown server command: {line}")


def main() -> int:
    args = parse_arguments()
    if args.host != "127.0.0.1":
        print("Only IPv4 loopback 127.0.0.1 is supported by this local control server.", file=sys.stderr)
        return 2
    root = Path(args.root).resolve()

    if not root.is_dir() or not (root / "index.html").is_file():
        print(f"Project root is not a directory: {root}", file=sys.stderr)
        return 2

    runtime = ServerRuntime(
        root=root,
        host=args.host,
        port=args.port,
        open_mode=args.open,
        log_requests=args.log_requests,
        control_api_enabled=not args.no_control_api,
    )

    handler = make_handler(runtime)
    try:
        server = ReusableThreadingHTTPServer((runtime.host, runtime.port), handler)
    except (OSError, OverflowError, ValueError) as error:
        print(f"Server bind failed: {error}", file=sys.stderr)
        return 2
    runtime.server = server
    runtime.port = int(server.server_address[1])

    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()

    print(f"Serving project at {runtime.url()}")
    print(f"Project root: {runtime.root}")
    print(f"JSON control API: {'enabled' if runtime.control_api_enabled else 'disabled'} at {CONTROL_COMMAND_PATH}")

    if runtime.open_mode != "none":
        time.sleep(0.2)
        opened_mode = runtime.open_viewer()
        print(f"Viewer open mode: {opened_mode}")

    try:
        if sys.stdin.isatty() and not args.no_control_prompt:
            threading.Thread(target=run_control_prompt, args=(runtime,), daemon=True).start()
        while server_thread.is_alive():
            server_thread.join(timeout=0.25)
    except KeyboardInterrupt:
        pass
    finally:
        server.shutdown()
        server.server_close()
        runtime.server = None
        print("Server stopped.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
