#!/usr/bin/env python3
"""Build the contract-factory page, or serve it live.

    python3 -I build.py [--root PROJECT] [--data export.json] --out page.html     one self-contained snapshot
    python3 -I build.py serve [--root PROJECT] [--port 8765] [--open]            live page, follows the workspace

Without --data it runs `contract-tools export` (the copy shipped with contract-init) in the project root.
`serve` listens on 127.0.0.1 only. It watches the workspace (contracts, tickets, flow.json, scope.txt) once a second,
runs the export again when a file changes, and pushes the new data to every open page (Server-Sent Events).
It reads the workspace and never writes to it. Standard library only.
"""
import argparse
import hashlib
import json
import subprocess
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOOLS = HERE.parent / "contract-init" / "templates" / "contract-tools.py"


def export(root):
    r = subprocess.run([sys.executable, "-I", str(TOOLS), "--root", str(root), "export"], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr or r.stdout)
    json.loads(r.stdout)  # fail early on a broken export
    return r.stdout


def page(data, live=False):
    text = (HERE / "template.html").read_text(encoding="utf-8")
    for mark, part in (("/*STYLE*/", (HERE / "style.css").read_text(encoding="utf-8")),
                       ("/*SCRIPT*/", (HERE / "renderer.js").read_text(encoding="utf-8")),
                       ("/*GRAPH*/", (HERE / "graph.js").read_text(encoding="utf-8")),
                       ("/*LIVEJS*/", (HERE / "live.js").read_text(encoding="utf-8")),
                       ("/*LIVE*/", "window.CF_LIVE = true;" if live else ""),
                       ("/*DATA*/", data.replace("</", "<\\/"))):
        text = text.replace(mark, part, 1)
    return text


# --------------------------------------------------------------------------- live server

def workspace_of(root, data):
    """The workspace folder: the parent of the contracts folder named by the export."""
    d = json.loads(data)
    paths = [c["path"] for c in d["contracts"]] + [t["path"] for t in d["tickets"]]
    return (root / paths[0]).resolve().parent.parent if paths else root


def fingerprint(ws):
    h = hashlib.sha1()
    for f in sorted(ws.rglob("*")):
        if f.is_file() and f.suffix in (".md", ".json", ".txt") and "handoff" not in f.parts:
            st = f.stat()
            h.update(f"{f}:{st.st_mtime_ns}:{st.st_size}".encode())
    return h.hexdigest()


class Live:
    """Keeps the latest export and wakes the event streams when it changes."""

    def __init__(self, root):
        self.root, self.data = root, export(root)
        self.ws = workspace_of(root, self.data)
        self.version, self.cond = 0, threading.Condition()

    def watch(self):
        last = fingerprint(self.ws)
        while True:
            time.sleep(1)
            fp = fingerprint(self.ws)
            if fp == last:
                continue
            time.sleep(0.3)  # let a burst of writes settle
            fp = fingerprint(self.ws)
            try:
                data = export(self.root)
            except Exception as e:  # a half-written file: keep the last good data, retry on the next change
                print("export failed:", str(e).strip()[:200], flush=True)
                last = fp
                continue
            last = fp
            if data != self.data:
                with self.cond:
                    self.data, self.version = data, self.version + 1
                    self.cond.notify_all()
                print(time.strftime("%H:%M:%S"), "workspace changed, page updated", flush=True)


def handler(live):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            if self.path.split("?")[0] in ("/", "/index.html"):
                body = page(live.data, live=True).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            elif self.path.startswith("/events"):
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-cache")
                self.end_headers()
                seen = live.version
                try:
                    self.wfile.write(b"event: hello\ndata: {}\n\n")
                    self.wfile.flush()
                    while True:
                        with live.cond:
                            live.cond.wait_for(lambda: live.version != seen, timeout=15)
                            changed, seen, data = live.version != seen, live.version, live.data
                        msg = ("event: data\ndata: " + data.replace("\n", "") + "\n\n") if changed else ": keep-alive\n\n"
                        self.wfile.write(msg.encode("utf-8"))
                        self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError):
                    pass
            else:
                self.send_error(404)
    return H


def serve(a):
    root = Path(a.root).resolve()
    live = Live(root)
    threading.Thread(target=live.watch, daemon=True).start()
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), handler(live))
    srv.daemon_threads = True
    url = f"http://127.0.0.1:{a.port}/"
    print(f"contract-factory live on {url} · watching {live.ws} · Ctrl-C to stop", flush=True)
    if a.open:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


def main():
    ap = argparse.ArgumentParser(prog="contract-factory")
    ap.add_argument("cmd", nargs="?", choices=["build", "serve"], default="build")
    ap.add_argument("--root", default=".")
    ap.add_argument("--data")
    ap.add_argument("--out")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--open", action="store_true")
    a = ap.parse_args()
    if a.cmd == "serve":
        return serve(a)
    if not a.out:
        ap.error("--out is required to build a snapshot")
    data = Path(a.data).read_text(encoding="utf-8") if a.data else export(Path(a.root).resolve())
    Path(a.out).write_text(page(data), encoding="utf-8")
    print(f"written {a.out}")


if __name__ == "__main__":
    main()
