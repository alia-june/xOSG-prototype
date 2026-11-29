# Server Control Surface

The project includes a Python standard-library server with a same-origin JSON control API.

Run:

```bash
python tools/start_local_server.py
```

Open modes:

```bash
python tools/start_local_server.py --open edge-app
python tools/start_local_server.py --open browser
python tools/start_local_server.py --open none
```

Port and host:

```bash
python tools/start_local_server.py --host 127.0.0.1 --port 8080
python tools/start_local_server.py --port 0
```

The web UI has a **Server** page. It sends JSON POST requests to:

```text
/__server__/command
```

Supported JSON commands:

```json
{ "command": "status" }
```

```json
{ "command": "open" }
```

```json
{ "command": "shutdown" }
```

```json
{ "command": "echo", "payload": { "message": "test" } }
```

The control API is local and same-origin. It does not execute shell commands and does not open arbitrary URLs. The `open` command opens only this project's own local URL.

Disable the control API:

```bash
python tools/start_local_server.py --no-control-api
```

## Local security boundary

Only `127.0.0.1` is accepted. Use the exact URL printed by the launcher (not `localhost` or a different hostname). The server serves only `index.html` and allowlisted JS/JSON/CSS assets; it rejects directory listings, symlinks and traversal. The control API requires POST, the exact same Origin and Host, `X-CLI-Control: 1`, and JSON. The old GET status route returns 405. Requests are capped at 64 KiB, connections have a five-second socket timeout, and concurrent request handling is capped at 24. `--no-control-api` disables control. This browser-origin boundary is not authentication against other local programs: a local process can construct matching headers. Do not expose this server to a network or use it to serve untrusted content.
