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
import mimetypes
import os
import re
import sqlite3
import subprocess
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
BOOT = str(time.time_ns())  # changes at every server start: an open page reloads when it sees a new one
TOOLS = HERE.parent / "contract-init" / "templates" / "contract-tools.py"


def export(root):
    r = subprocess.run([sys.executable, "-I", str(TOOLS), "--root", str(root), "export"], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr or r.stdout)
    json.loads(r.stdout)  # fail early on a broken export
    return r.stdout


# characters of the agent dock: "lupin" is drawn in live.js; any other one is a local folder of images
# (not part of the toolkit) with a character.json: {"states": {state: file}, "icon": file}
CHARACTERS = Path.home() / ".local/share/contract-factory/characters"


def characters():
    return ["lupin"] + sorted(p.parent.name for p in CHARACTERS.glob("*/character.json"))


def character(name):
    """The pack of a character, with only the files that exist; None for the built-in one."""
    if name == "lupin":
        return None
    folder = CHARACTERS / name
    pack = json.loads((folder / "character.json").read_text(encoding="utf-8"))
    files = {f for f in [*pack["states"].values(), pack["icon"]] if Path(f).name == f and (folder / f).is_file()}
    missing = {*pack["states"].values(), pack["icon"]} - files
    if missing:
        raise SystemExit(f"character {name}: missing files {', '.join(sorted(missing))}")
    return {"name": name, "states": pack["states"], "icon": pack["icon"], "files": files, "dir": folder}


def page(data, live=False, agents=False, pack=None):
    js = ("window.CF_LIVE = true;" if live else "") + ("window.CF_AGENTS = true;" if agents else "")
    if pack:
        js += "window.CF_CHAR = " + json.dumps({k: pack[k] for k in ("name", "states", "icon")}).replace("</", "<\\/") + ";"
    text = (HERE / "template.html").read_text(encoding="utf-8")
    for mark, part in (("/*STYLE*/", (HERE / "style.css").read_text(encoding="utf-8")),
                       ("/*SCRIPT*/", (HERE / "renderer.js").read_text(encoding="utf-8")),
                       ("/*GRAPH*/", (HERE / "graph.js").read_text(encoding="utf-8")),
                       ("/*LIVEJS*/", (HERE / "live.js").read_text(encoding="utf-8")),
                       ("/*LIVE*/", js),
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
        self.agent = []  # agent events, append only
        self.agents = False
        self.pack = None  # images of the chosen character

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


# --------------------------------------------------------------------------- agents (experimental)

TEST = re.compile(r"pytest|unittest|\b(verify|lint|parity|test)\b|npm (run )?test|cargo test|go test")
FAIL = re.compile(r"[1-9]\d* (failed|problems?|errors?)\b|\bFAILED\b|Traceback")
AGENT_SAY = 140  # characters of an agent message shown on the page
# confused: this many failed actions in a row, or one file edited this many times within the window with no test passing
CONFUSED_FAILS, CONFUSED_EDITS, CONFUSED_WINDOW = 2, 4, 120
# opencode stores its sessions in one SQLite database, read only; the last events of the latest project session are shown
OPENCODE_DATA = Path(os.environ.get("XDG_DATA_HOME", str(Path.home() / ".local/share"))) / "opencode"
OPENCODE_DB = OPENCODE_DATA / "opencode.db"
OPENCODE_HISTORY = 80


def short(text, n=AGENT_SAY):
    text = " ".join(str(text).split())
    return text if len(text) <= n else text[: n - 1] + "…"


def full(text, n=4000):
    """The whole text of a message, kept within a size a page can show."""
    text = str(text).strip()
    return text if len(text) <= n else text[: n - 1] + "…"


def tool_line(name, inp, root):
    """One short line for a tool call, plus the project file it touches."""
    f = inp.get("file_path") or inp.get("notebook_path") or inp.get("path") or ""
    rel = ""
    if f:
        try:
            rel = str(Path(f).resolve().relative_to(root))
        except ValueError:
            rel = f
    if name == "Bash":
        return short(inp.get("description") or inp.get("command", "")), rel
    if name in ("Read", "Edit", "Write", "MultiEdit", "NotebookEdit"):
        verb = {"Read": "legge", "Write": "scrive"}.get(name, "modifica")
        return f"{verb} {rel}", rel
    if name in ("Grep", "Glob"):
        return short(f"cerca {inp.get('pattern', '')}"), rel
    if name in ("Agent", "Task"):
        return short("subagente: " + (inp.get("description") or "")), rel
    if name == "TodoWrite":
        todos = inp.get("todos") or []
        done = sum(1 for t in todos if t.get("status") == "completed")
        now = next((t.get("activeForm") or t.get("content") for t in todos if t.get("status") == "in_progress"), "")
        return short(f"todo {done}/{len(todos)} {now}"), rel
    if name == "Skill":
        return short("skill " + str(inp.get("skill", ""))), rel
    return name, rel


def oc_tool_line(name, inp, root):
    """One short line for an opencode tool call, plus the project file it touches."""
    f = inp.get("filePath") or inp.get("path") or ""
    rel = ""
    if f:
        try:
            rel = str(Path(f).resolve().relative_to(root))
        except ValueError:
            rel = f
    if name == "bash":
        return short(inp.get("description") or inp.get("command", "")), rel
    if name in ("read", "write", "edit", "multiedit", "notebookedit"):
        verb = {"read": "legge", "write": "scrive"}.get(name, "modifica")
        return f"{verb} {rel}", rel
    if name in ("grep", "glob"):
        return short(f"cerca {inp.get('pattern', '')}"), rel
    if name in ("task", "agent"):
        return short("subagente: " + (inp.get("description") or "")), rel
    if name == "todowrite":
        todos = inp.get("todos") or []
        done = sum(1 for t in todos if t.get("status") == "completed")
        now = next((t.get("activeForm") or t.get("content") for t in todos if t.get("status") == "in_progress"), "")
        return short(f"todo {done}/{len(todos)} {now}"), rel
    if name == "webfetch":
        return short("legge " + str(inp.get("url", ""))), rel
    if name == "websearch":
        return short("cerca " + str(inp.get("query", ""))), rel
    if name == "skill":
        return short("skill " + str(inp.get("name") or inp.get("skill") or "")), rel
    if name == "question":
        questions = inp.get("questions") or []
        return short(" · ".join(q.get("question", "") for q in questions)), rel
    return name, rel


class OpenCode:
    """Follows the opencode sessions of the project (~/.local/share/opencode/opencode.db), read only.
    Reads message parts: user/assistant text, reasoning, tool calls and their results. The first poll shows
    the last events of the latest project session, then it follows the database live."""

    def __init__(self, root, live):
        self.root, self.live = Path(root).resolve(), live
        self.seen = set()  # (session, part, kind) already emitted
        self.cursor = {}  # session -> max part time_updated already read
        self.loaded = set()  # sessions whose recent history was shown

    def connect(self):
        if not OPENCODE_DB.exists():
            return None
        try:
            con = sqlite3.connect(f"file:{OPENCODE_DB}?mode=ro", uri=True, timeout=1)
            con.row_factory = sqlite3.Row
            con.execute("pragma busy_timeout=1000")
            return con
        except sqlite3.Error:
            return None

    def sessions(self, con):
        rows = con.execute("select id, parent_id, directory, time_updated, title from session where directory is not null").fetchall()
        mine = [r for r in rows if r["directory"] and Path(r["directory"]).resolve() == self.root]
        if not mine:
            return {}
        roots = [r for r in mine if not r["parent_id"]]
        latest = max(roots or mine, key=lambda r: r["time_updated"] or 0)
        ids = {latest["id"]}
        changed = True
        while changed:
            changed = False
            for r in mine:
                if r["parent_id"] in ids and r["id"] not in ids:
                    ids.add(r["id"])
                    changed = True
        return {sid: (sid != latest["id"], next((r["title"] or "" for r in mine if r["id"] == sid), "")) for sid in ids}

    def rows(self, con, sid, after=None, limit=None):
        q = ("select p.id, p.message_id, p.time_created, p.time_updated, p.data, m.data as mdata "
             "from part p join message m on m.id = p.message_id where p.session_id = ?")
        if after is not None:
            return con.execute(q + " and p.time_updated > ? order by p.time_updated", (sid, after)).fetchall()
        if limit:
            return con.execute(f"select * from ({q} order by p.time_updated desc limit ?) order by time_updated",
                               (sid, limit)).fetchall()
        return con.execute(q + " order by p.time_updated", (sid,)).fetchall()

    def poll(self):
        con = self.connect()
        if con is None:
            return []
        try:
            out = []
            for sid, (side, title) in self.sessions(con).items():
                out += self.session(con, sid, side, title)
            return out
        finally:
            con.close()

    def session(self, con, sid, side, title):
        out = []
        if sid not in self.loaded:
            self.loaded.add(sid)
            rows = self.rows(con, sid, limit=OPENCODE_HISTORY)
            prompt = con.execute(
                "select p.id, p.message_id, p.time_created, p.time_updated, p.data, m.data as mdata "
                "from part p join message m on m.id = p.message_id "
                "where p.session_id = ? and json_extract(m.data, '$.role') = 'user' "
                "and json_extract(p.data, '$.type') = 'text' order by p.time_created desc limit 1", (sid,)).fetchone()
            if prompt is not None and prompt["id"] not in {r["id"] for r in rows}:
                rows = [prompt] + rows
            self.cursor[sid] = max([r["time_updated"] or 0 for r in rows] or [0])
        else:
            rows = self.rows(con, sid, after=self.cursor.get(sid, 0))
            if rows:
                self.cursor[sid] = max(r["time_updated"] or 0 for r in rows)
        for row in rows:
            out += self.part(sid, side, title, row)
        return out

    @staticmethod
    def stamp(ms):
        try:
            return time.strftime("%H:%M:%S", time.localtime((ms or 0) / 1000))
        except (ValueError, OSError):
            return time.strftime("%H:%M:%S")

    def part(self, sid, side, title, row):
        try:
            d = json.loads(row["data"])
            md = json.loads(row["mdata"] or "{}")
        except (ValueError, TypeError):
            return []
        role, finish = md.get("role"), (md.get("finish") or "").lower()
        done = bool((md.get("time") or {}).get("completed"))
        kind = d.get("type")
        base = {"session": sid[:8], "side": side, "title": title, "time": self.stamp(row["time_created"]),
                "ts": time.time(), "agent": "opencode"}
        out = []

        def emit(ekind, key, **kw):
            marker = (sid, row["id"], key)
            if marker in self.seen:
                return
            self.seen.add(marker)
            out.append({**base, "kind": ekind, **kw})

        if kind == "text":
            text = (d.get("text") or "").strip()
            if role == "user" and text:
                emit("prompt", "prompt", text=short(text), full=full(text))
            elif role == "assistant" and done and text:
                emit("say", "say", text=short(text), full=full(text))
        elif kind == "reasoning" and role == "assistant" and done:
            text = (d.get("text") or "").strip()
            if text:
                emit("think", "think", text=short(text), full=full(text))
        elif kind == "tool":
            st = d.get("state") or {}
            status, inp = st.get("status"), st.get("input") or {}
            name = d.get("tool", "")
            ident = d.get("callID") or row["id"]
            if name == "question":
                if status in ("running", "completed", "error"):
                    asked = " · ".join(q.get("question", "") for q in inp.get("questions") or [])
                    emit("ask", "ask", id=ident, text=short(asked), full=full(asked))
                if status in ("completed", "error"):
                    emit("result", "result", id=ident)
                return out
            line, f = oc_tool_line(name, inp, self.root)
            test = name == "bash" and bool(TEST.search(inp.get("command", "")))
            if status in ("running", "completed", "error"):
                emit("tool", "tool", id=ident, tool=name, text=line, file=f, test=test,
                     full=full(inp.get("command") or inp.get("prompt") or line))
            if status in ("completed", "error"):
                output = st.get("output") or (st.get("metadata") or {}).get("output") or ""
                if status == "error" or (test and FAIL.search(output or "")):
                    emit("error", status, id=ident, text=short(output, 100), test=test, full=full(output))
                elif test:
                    lines = (output or "").strip().splitlines()
                    emit("pass", status, id=ident, text=short(lines[-1] if lines else "ok", 100), full=full(output))
                else:
                    emit("result", status, id=ident)
        if done and finish in ("stop", "end_turn"):
            marker = (sid, row["message_id"], "turn-end")
            if marker not in self.seen:
                self.seen.add(marker)
                out.append({**base, "kind": "end"})
        return out


class Agents:
    """Follows the Claude Code transcripts of the project (~/.claude/projects/<root>/*.jsonl), read only.

    Each new line becomes at most a few short events: a prompt of the user, thinking, a message, a tool call
    or a question, its result (ok, test passed, error, or confused), the end of the turn.
    Starts at the end of every file, so only what happens after the server starts is shown."""

    def __init__(self, root, live):
        self.root, self.live = root, live
        self.dir = Path.home() / ".claude" / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(root))
        self.pos = {}
        self.calls = {}  # tool_use id -> True when it runs tests, lint or verifications
        self.fails = {}  # (session, subagent) -> failed actions in a row
        self.edits = {}  # (session, subagent) -> {file: times of its recent edits}

    def events(self, rec, session):
        side = bool(rec.get("isSidechain"))
        who, out = (session, side), []
        m = rec.get("message") or {}
        kind, content = rec.get("type"), m.get("content")
        if kind == "system" and rec.get("subtype") == "turn_duration":
            out.append({"kind": "end"})
        elif kind == "user" and not rec.get("isMeta") and not rec.get("isCompactSummary") and not self.is_result(content):
            said = content if isinstance(content, str) else " ".join(
                b.get("text", "") for b in content or [] if isinstance(b, dict))
            if said.startswith("[Request interrupted"):
                out.append({"kind": "end"})
            elif said and not said.startswith(("<local-command", "<command-name>")):  # built-in commands start no turn
                out.append({"kind": "prompt"})
        elif kind in ("assistant", "user") and isinstance(content, list):
            for b in content:
                t = b.get("type")
                if kind == "assistant" and t == "thinking":
                    out.append({"kind": "think", "text": short(b.get("thinking") or ""), "full": full(b.get("thinking") or "")})
                elif kind == "assistant" and t == "text" and b.get("text", "").strip():
                    out.append({"kind": "say", "text": short(b["text"]), "full": full(b["text"])})
                    if m.get("stop_reason") == "end_turn":
                        out.append({"kind": "end"})
                elif kind == "assistant" and t == "tool_use":
                    out += self.call(b, who)
                elif kind == "user" and t == "tool_result":
                    out.append(self.result(b, who))
        for e in out:
            e.update(session=session[:8], side=side, time=time.strftime("%H:%M:%S"), ts=time.time(), agent="claude")
        return out

    @staticmethod
    def is_result(content):
        return isinstance(content, list) and any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content)

    def call(self, b, who):
        name, inp, ident = b.get("name", ""), b.get("input") or {}, b.get("id")
        if name == "AskUserQuestion":
            asked = " · ".join(q.get("question", "") for q in inp.get("questions") or [])
            return [{"kind": "ask", "id": ident, "text": short(asked), "full": full(asked)}]
        line, f = tool_line(name, inp, self.root)
        test = name == "Bash" and bool(TEST.search(inp.get("command", "")))
        if test:
            self.calls[ident] = True
        out = [{"kind": "tool", "id": ident, "tool": name, "text": line, "file": f, "test": test,
                "full": full(inp.get("command") or inp.get("prompt") or line)}]
        if f and name in ("Edit", "Write", "MultiEdit", "NotebookEdit"):
            times = self.edits.setdefault(who, {}).setdefault(f, [])
            times[:] = [t for t in times if time.time() - t < CONFUSED_WINDOW] + [time.time()]
            if len(times) >= CONFUSED_EDITS:
                times.clear()
                why = f"{CONFUSED_EDITS} modifiche in poco tempo a {f}"
                out.append({"kind": "confused", "text": short(why), "full": why, "file": f})
        return out

    def result(self, b, who):
        c = b.get("content")
        c = c if isinstance(c, str) else " ".join(x.get("text", "") for x in c or [] if isinstance(x, dict))
        ident = b.get("tool_use_id")
        test = self.calls.pop(ident, False)
        if b.get("is_error") or (test and FAIL.search(c or "")):
            self.fails[who] = self.fails.get(who, 0) + 1
            kind = "confused" if self.fails[who] >= CONFUSED_FAILS else "error"
            return {"kind": kind, "id": ident, "text": short(c, 100), "test": test, "full": full(c)}
        self.fails[who] = 0
        if not test:
            return {"kind": "result", "id": ident}
        self.edits.pop(who, None)
        lines = (c or "").strip().splitlines()
        return {"kind": "pass", "id": ident, "text": short(lines[-1] if lines else "ok", 100), "full": full(c)}

    def watch(self):
        oc = OpenCode(self.root, self.live) if OPENCODE_DB.exists() else None
        while True:
            new = []
            for f in self.dir.rglob("*.jsonl") if self.dir.is_dir() else []:
                size = f.stat().st_size
                if f not in self.pos:
                    self.pos[f] = size  # skip the past, but pick up where a session busy right now is
                    if time.time() - f.stat().st_mtime < 120:
                        with f.open("rb") as fh:
                            fh.seek(max(0, size - 200_000))
                            tail = fh.read().splitlines()[1:]
                        last = []
                        for line in tail:
                            try:
                                last = self.events(json.loads(line), f.stem) or last
                            except (ValueError, AttributeError):
                                pass
                        new += last[-1:]
                    continue
                if size <= self.pos[f]:
                    continue
                with f.open("rb") as fh:
                    fh.seek(self.pos[f])
                    chunk = fh.read()
                cut = chunk.rfind(b"\n") + 1  # keep a half-written line for later
                self.pos[f] += cut
                session = f.stem if f.parent == self.dir else f.parent.parent.name if f.parent.name == "subagents" else f.stem
                for line in chunk[:cut].splitlines():
                    try:
                        new += self.events(json.loads(line), session)
                    except (ValueError, AttributeError):
                        pass
            if oc is not None:
                try:
                    new += oc.poll()
                except (sqlite3.Error, ValueError, OSError):
                    pass
            if new:
                with self.live.cond:
                    self.live.agent += new
                    self.live.cond.notify_all()
            time.sleep(0.5)


def handler(live):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            if self.path.split("?")[0] in ("/", "/index.html"):
                body = page(live.data, live=True, agents=live.agents, pack=live.pack).encode("utf-8")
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
                # a new page gets the recent events (including the history opencode loaded), then the live ones
                seen, sent = live.version, max(0, len(live.agent) - 120)
                try:
                    self.wfile.write(f'event: hello\ndata: {{"boot": "{BOOT}"}}\n\n'.encode())
                    self.wfile.flush()
                    while True:
                        with live.cond:
                            live.cond.wait_for(lambda: live.version != seen or len(live.agent) != sent, timeout=15)
                            changed, seen, data = live.version != seen, live.version, live.data
                            fresh, sent = live.agent[sent:], len(live.agent)
                        msg = ("event: data\ndata: " + data.replace("\n", "") + "\n\n") if changed else ""
                        msg += "".join("event: agent\ndata: " + json.dumps(e, ensure_ascii=False) + "\n\n" for e in fresh)
                        msg = msg or ": keep-alive\n\n"
                        self.wfile.write(msg.encode("utf-8"))
                        self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError):
                    pass
            elif live.pack and self.path.startswith("/char/") and self.path[6:].split("?")[0] in live.pack["files"]:
                file = live.pack["dir"] / self.path[6:].split("?")[0]
                body = file.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", mimetypes.guess_type(file.name)[0] or "application/octet-stream")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-cache")  # a pack can be recut under the same names
                self.end_headers()
                self.wfile.write(body)
            else:
                self.send_error(404)
    return H


def serve(a):
    root = Path(a.root).resolve()
    live = Live(root)
    threading.Thread(target=live.watch, daemon=True).start()
    if a.agents:
        live.agents = True
        live.pack = character(a.agents)
        ag = Agents(root, live)
        threading.Thread(target=ag.watch, daemon=True).start()
        where = str(ag.dir)
        if OPENCODE_DB.exists():
            where += f" and opencode in {OPENCODE_DB}"
        print(f"following agent sessions in {where} (experimental)", flush=True)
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
    ap.add_argument("--agents", nargs="?", const="lupin", choices=characters(), metavar="CHARACTER",
                    help="experimental: follow the Claude Code and opencode sessions of the project; CHARACTER is one of "
                         + ", ".join(characters()) + " (default lupin)")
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
