#!/usr/bin/env python3
"""Build the contract-factory page, or serve it live.

    python3 -I build.py [--root PROJECT] [--data export.json] --out page.html     one self-contained snapshot
    python3 -I build.py add-path [FOLDER]                                        register a project (default: this folder)
    python3 -I build.py start [--port 8765] [--open]                             live pages of all registered projects
    python3 -I build.py list | remove-path [FOLDER] | password

Without --data it runs `contract-tools export` (the copy shipped with reinit) in the project root.
`start` runs the one server of this computer (hub.py), which listens on 127.0.0.1 only (access.py says
who is answered; `password` sets a password). The server watches the workspace (contracts, tickets, flow.json, scope.txt) once a second,
runs the export again when a file changes, and pushes the new data to every open page (Server-Sent Events).
Every project is followed with its agents; with a password and herdr, the page also sends them messages and keys
(control.py, herdr.py). It reads the workspace; the only writing is a file saved from the page (`/write`, with the check of what it touched started by contract-tools). Standard library only.
"""
import argparse
import datetime
import getpass
import hashlib
import json
import mimetypes
import os
import re
import secrets
import shutil
import signal
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.append(str(HERE))  # -I leaves the script's folder out; last, so it shadows nothing
import characters  # noqa: E402
import claude_sessions  # noqa: E402
import pi_sessions  # noqa: E402
import access  # noqa: E402
import hub  # noqa: E402
import registry  # noqa: E402
import refs  # noqa: E402
import control  # noqa: E402
from herdr import AdapterError, Herdr  # noqa: E402

BOOT = str(time.time_ns())  # changes at every server start: an open page reloads when it sees a new one
TOOLS = HERE.parent / "reinit" / "templates" / "contract-tools.py"
CHECK_AFTER = 20  # seconds from the last save from the page to the check of what it called for
WRITE_MAX = 1_000_000  # bytes of a file saved from the page


def export(root):
    r = subprocess.run([sys.executable, "-I", str(TOOLS), "--root", str(root), "export"], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr or r.stdout)
    json.loads(r.stdout)  # fail early on a broken export
    return r.stdout


def page(data, live=False, agents=False, pack=None, nonce=None, bar=None):
    """nonce: only the template's scripts run (set when the control bar is on, which `bar` can say apart)."""
    bar = bool(nonce) if bar is None else bar
    js = ("window.CF_LIVE = true;" if live else "") + ("window.CF_AGENTS = true;" if agents else "")
    if bar:
        js += "window.CF_CONTROL = true;"
    if pack:
        js += "window.CF_CHAR = " + json.dumps({k: pack[k] for k in ("name", "states", "icon")}).replace("</", "<\\/") + ";"
    text = (HERE / "template.html").read_text(encoding="utf-8").replace("__ICON__", access.icon(), 1)
    if nonce:  # only the scripts of the template get it, before any content goes in
        text = text.replace("<script>", f'<script nonce="{nonce}">')
    for mark, part in (("/*STYLE*/", (HERE / "style.css").read_text(encoding="utf-8")),
                       ("/*SCRIPT*/", (HERE / "renderer.js").read_text(encoding="utf-8")),
                       ("/*GRAPH*/", (HERE / "graph.js").read_text(encoding="utf-8")),
                       ("/*HIGHLIGHTJS*/", (HERE / "highlight.js").read_text(encoding="utf-8")),
                       ("/*LIVEJS*/", (HERE / "live.js").read_text(encoding="utf-8")),
                       ("/*CONTROLJS*/", (HERE / "control.js").read_text(encoding="utf-8") if bar else ""),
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
        if f.is_file() and f.suffix in (".md", ".json", ".txt") and "handoff" not in f.parts and "stages" not in f.parts:
            st = f.stat()
            h.update(f"{f}:{st.st_mtime_ns}:{st.st_size}".encode())
    return h.hexdigest()


class Live:
    """Keeps the latest export and wakes the event streams when it changes."""

    def __init__(self, root):
        self.root, self.data = root, export(root)
        self.ws = workspace_of(root, self.data)
        self.version, self.cond = 0, threading.Condition()
        self.token = secrets.token_hex(4)  # tells a reopened project from the one a page was following
        self.agent = []  # agent events, append only
        self.agents = False  # whether the page shows the agents: on for every project the factory opens
        self.follower = None  # the Agents reading the transcripts
        self.control = None  # the control bar, when the computer can command the agents
        self.closed = False  # the project left the server: its threads and streams end
        self.refs = refs.Refs(root, self.ws, self.contracts)  # what the chat's references stand for
        self.timer, self.timer_lock, self.checking = None, threading.Lock(), threading.Lock()  # the check that follows a save
        self.site_key = secrets.token_urlsafe(18)  # opens the pages of the project (/site/<key>/...): their own files carry no cookie

    def stage_list(self):
        """What the dock lists: the stages (files of the workspace's `stages/`, in the order they were created, with their state, dates and how
        many operations were written), the handoffs of the first versions named by date, (the register's entries come with the page's data)."""
        root, stages, handoffs = Path(self.root).resolve(), [], []

        def read(f):
            try:
                return f.resolve().relative_to(root).as_posix(), f.read_text(encoding="utf-8", errors="replace")[:20000]
            except (OSError, ValueError):
                return None, ""

        def meta(text):
            head = re.match(r"^---\n(.*?)\n---\n", text, re.S)
            return dict(re.findall(r"^([A-Za-z_]+):[ \t]*(.*)$", head.group(1), re.M)) if head else {}

        for folder in (self.ws / "stages", self.ws / "handoff"):
            for f in sorted(folder.glob("*.md")) if folder.is_dir() else []:
                path, text = read(f)
                if not path:
                    continue
                m = re.match(r"^(\d{4}-\d\d-\d\d)-(\d\d)(\d\d)$", f.stem)
                if m:
                    handoffs.append({"path": path, "name": f"{m.group(1)} {m.group(2)}:{m.group(3)}", "when": f"{m.group(1)} {m.group(2)}:{m.group(3)}"})
                    continue
                fm = meta(text)
                section = lambda title: (re.search(rf"^## {title}\s*\n(.*?)(?=^## |\Z)", text, re.M | re.S) or [None, ""])[1]
                summary = next((l.strip() for l in section("Summary").splitlines() if l.strip()), "")
                goals = re.findall(r"^\|\s*\d+\s*\|", section("Goals"), re.M)
                steps = re.findall(r"^- \S+ · [^·]+ · step ·", section("Log"), re.M)
                locks = re.findall(r"^\|\s*\[([^\]]+)\]\([^)]*\)\s*\|\s*held", section("Locks") or section("Contracts"), re.M)
                stages.append({"path": path, "name": fm.get("name") or f.stem, "status": fm.get("status", ""), "created": fm.get("created", ""),
                               "started": fm.get("started", ""), "ended": fm.get("ended", ""), "goal": summary, "goals": len(goals), "total": len(steps),
                               "locks": locks, "related": re.findall(r"[\w-]+", fm.get("related", ""))})
        return {"stages": sorted(stages, key=lambda x: (x["created"], x["name"])), "handoffs": sorted(handoffs, key=lambda h: h["when"], reverse=True)}

    @property
    def pack(self):
        """Images of the character chosen on this computer, as it is chosen now."""
        return characters.current()

    def close(self):
        with self.cond:
            self.closed = True
            self.cond.notify_all()
        with self.timer_lock:
            if self.timer:
                self.timer.cancel()

    # ------------------------------------------------------------------ writing from the page
    def tool(self, *args, timeout=60):
        """The project's contract-tools, run on its root: the only thing that writes the workspace."""
        return subprocess.run([sys.executable, "-I", str(TOOLS), "--root", str(self.root), *args], capture_output=True, text=True, timeout=timeout)

    @staticmethod
    def last_json(r):
        try:
            return json.loads((r.stdout.strip().splitlines() or [""])[-1])
        except ValueError:
            return None

    def write(self, path, text, sha):
        """A file saved from the page: (status, answer). The contracts it calls for enter the scope (what is left to check), and the check
        of them starts a little after the last save."""
        real = self.refs.find(path)
        if not real or not real.is_file():
            return 404, {"error": "gone", "message": "il file non c'è più nel progetto"}
        name = real.relative_to(Path(self.root).resolve()).as_posix()
        try:
            dry = self.last_json(self.tool("scope", "touch", name, "--dry"))
        except (OSError, subprocess.TimeoutExpired) as e:
            return 500, {"error": "tool", "message": f"contract-tools non risponde: {e}"}
        if dry is None:
            return 500, {"error": "tool", "message": "contract-tools non ha risposto come previsto: il file non è stato toccato"}
        if dry.get("refused"):
            who = ", ".join(sorted(set(dry["locked"].values())))
            return 409, {"error": "locked", "message": f"il contratto è tenuto dallo stage {who}: aspetta che finisca, o prendi tu il lock"}
        done = self.refs.write(path, text, sha)
        if "error" in done:
            return (409 if done["error"] == "conflict" else 404 if done["error"] == "gone" else 400), done
        info = self.last_json(self.tool("scope", "touch", name)) or dry
        notes = []
        if info.get("contracts"):
            notes.append("Da controllare: " + ", ".join(info["contracts"]) + f". Il controllo parte tra {CHECK_AFTER} secondi dall'ultimo salvataggio.")
            self.schedule_check()
        elif info.get("off_contract"):
            notes.append("Nessun contratto governa questo file.")
        if info.get("contracts") or info.get("record"):
            stem = Path(name).stem
            bad = [l[5:] for l in self.tool("lint").stdout.splitlines() if l.startswith("FAIL") and stem in l]
            notes += [("Il lint trova: " + l) for l in bad[:5]]
        if info.get("locked"):
            notes.append("Attenzione: " + ", ".join(f"{c} è tenuto dallo stage {h}" for c, h in info["locked"].items()) + ".")
        return 200, {"ok": True, "sha": done["sha"], "contracts": info.get("contracts", []), "note": " ".join(notes)}

    def schedule_check(self):
        with self.timer_lock:
            if self.timer:
                self.timer.cancel()
            self.timer = threading.Timer(CHECK_AFTER, self.check_scope)
            self.timer.daemon = True
            self.timer.start()

    def check_scope(self):
        """The parity check of the scope: one at a time, the page follows through the workspace (the scope and the tickets change)."""
        if self.closed:
            return
        with self.checking:
            try:
                r = self.tool("scope", "check", timeout=1800)
                print(time.strftime("%H:%M:%S"), "scope check:", (r.stdout.strip().splitlines() or ["-"])[-1], flush=True)
            except (OSError, subprocess.TimeoutExpired) as e:
                print(time.strftime("%H:%M:%S"), "scope check failed:", e, flush=True)

    def contracts(self):
        return json.loads(self.data)["contracts"]

    def watch(self):
        last = fingerprint(self.ws)
        while not self.closed:
            time.sleep(1)
            if not self.ws.is_dir():
                if self.relocate():
                    last = fingerprint(self.ws)
                else:
                    time.sleep(2)  # moved halfway, or gone: keep the last good data and ask again
                continue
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
            if not self.ws.is_dir():  # moved while we were reading: this export may be empty
                continue
            last = fp
            self.publish(data)

    def relocate(self):
        """The watched folder is gone: ask the project where its workspace is now. False until it names one that exists."""
        try:
            data = export(self.root)
        except Exception:
            return False
        ws = workspace_of(self.root, data)
        if not ws.is_dir() or ws == Path(self.root).resolve():  # no contract found yet
            return False
        self.ws = self.refs.ws = ws
        self.publish(data)
        return True

    def publish(self, data):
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


def full(text, n=20_000):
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
        self.followed = set()  # conversations chosen in the chat, wherever they run
        self.cache = {}  # conversation -> (state, its messages)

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

    @staticmethod
    def all_sessions(con):
        return con.execute("select id, parent_id, directory, time_updated, title from session where directory is not null").fetchall()

    def latest(self, rows):
        """The conversation of the project written last, or None."""
        mine = [r for r in rows if r["directory"] and Path(r["directory"]).resolve() == self.root]
        roots = [r for r in mine if not r["parent_id"]]
        return max(roots or mine, key=lambda r: r["time_updated"] or 0) if mine else None

    @staticmethod
    def family(rows, top):
        """A session and its subagents."""
        ids, changed = {top}, True
        while changed:
            changed = False
            for r in rows:
                if r["parent_id"] in ids and r["id"] not in ids:
                    ids.add(r["id"])
                    changed = True
        return [r for r in rows if r["id"] in ids]

    def sessions(self, con):
        """{session: (is a subagent, title, its conversation)} for the latest of the project and the chosen ones."""
        rows = self.all_sessions(con)
        latest = self.latest(rows)
        out = {}
        for top in ({latest["id"]} if latest else set()) | set(self.followed):
            for r in self.family(rows, top):
                out[r["id"]] = (r["id"] != top, r["title"] or "", top)
        return out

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
            for sid, (side, title, top) in self.sessions(con).items():
                out += self.session(con, sid, side, title, top)
            return out
        finally:
            con.close()

    def session(self, con, sid, side, title, top):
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
            out += self.part(sid, side, title, row, top)
        return out

    @staticmethod
    def stamp(ms):
        try:
            return time.strftime("%H:%M:%S", time.localtime((ms or 0) / 1000))
        except (ValueError, OSError):
            return time.strftime("%H:%M:%S")

    def part(self, sid, side, title, row, top):
        try:
            d = json.loads(row["data"])
            md = json.loads(row["mdata"] or "{}")
        except (ValueError, TypeError):
            return []
        role, finish = md.get("role"), (md.get("finish") or "").lower()
        done = bool((md.get("time") or {}).get("completed"))
        kind = d.get("type")
        base = {"session": top, "side": side, "title": title, "time": self.stamp(row["time_created"]),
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


    # ------------------------------------------------------------------ for the chat and its history
    def follow(self, ident):
        self.followed.add(ident)

    def messages(self, con, rows, top):
        family = self.family(rows, top)
        state = tuple(sorted((r["id"], r["time_updated"] or 0) for r in family))
        known = self.cache.get(top)
        if known and known[0] == state:
            return known[1]
        replay, found = OpenCode(self.root, None), []  # its own memory: reading the past must not touch the live one
        for s in family:
            for row in replay.rows(con, s["id"]):
                for e in replay.part(s["id"], s["id"] != top, s["title"] or "", row, top):
                    if e["kind"] not in ("end", "result"):
                        day = time.strftime("%d/%m", time.localtime((row["time_created"] or 0) / 1000))
                        found.append((row["time_created"] or 0, {"kind": e["kind"], "text": e.get("text", ""),
                                      "full": e.get("full") or e.get("text", ""), "time": e["time"], "day": day, "side": s["id"] != top}))
        out = [m for _, m in sorted(found, key=lambda x: x[0])]
        self.cache[top] = (state, out)
        return out

    def conversation(self, ident):
        """(title, last write in seconds, messages) of a conversation; without an id, of the latest of the project."""
        con = self.connect()
        if con is None:
            return None
        try:
            rows = self.all_sessions(con)
            top = next((r for r in rows if r["id"] == ident), None) if ident else self.latest(rows)
            if not top:
                return None
            return (top["id"], top["title"] or "", max(r["time_updated"] or 0 for r in self.family(rows, top["id"])) / 1000,
                    self.messages(con, rows, top["id"]))
        except sqlite3.Error:
            return None
        finally:
            con.close()

    def session_of(self, pids, dirs, alone):
        """The conversation of an opencode process, or None when it cannot be told: never a guess.
        With one opencode agent in its folder (`alone`): the latest one written there since the process started.
        Otherwise, or before it writes: the one named on its command line."""
        named, started = None, []
        for pid in pids:
            try:
                args = Path(f"/proc/{int(pid)}/cmdline").read_bytes().decode("utf-8", "replace").split("\0")
                named = named or next((m.group(1) for i, a in enumerate(args)
                                       if (m := re.fullmatch(r"(?:--session=|-s |--session )?(ses_[A-Za-z0-9]+)", a))
                                       and (a.startswith("--session=") or i and args[i - 1] in ("-s", "--session"))), None)
                ticks = int(Path(f"/proc/{int(pid)}/stat").read_text().rsplit(")", 1)[1].split()[19])
                boot = next(int(line.split()[1]) for line in Path("/proc/stat").read_text().splitlines() if line.startswith("btime"))
                started.append(boot + ticks / os.sysconf("SC_CLK_TCK"))
            except (OSError, ValueError, IndexError, StopIteration):
                continue
        con = self.connect()
        if con is None:
            return None
        try:
            rows = self.all_sessions(con)
        except sqlite3.Error:
            return None
        finally:
            con.close()
        if alone and started:
            where = {Path(d).resolve() for d in dirs}
            recent = [r for r in rows if not r["parent_id"] and Path(r["directory"]).resolve() in where
                      and max(x["time_updated"] or 0 for x in self.family(rows, r["id"])) / 1000 >= min(started) - 2]
            if recent:
                return max(recent, key=lambda r: r["time_updated"] or 0)["id"]
        return named if any(r["id"] == named for r in rows) else None


def answers(items):
    """The history of a conversation as its answers: one per turn (what follows a prompt of the user), the last message
    that tells or asks something being the answer, and everything else of the turn (thinking, tools, earlier messages,
    subagents) its `steps`. A turn with no such message is shown as work done, still going when it is the last."""
    turns, cur = [], []
    for m in items:
        if m["kind"] == "prompt" and not m.get("side"):
            if cur:
                turns.append(cur)
            cur = []
        elif m["kind"] != "prompt":
            cur.append(m)
    if cur:
        turns.append(cur)
    small = lambda m: {k: m.get(k, "") for k in ("kind", "text", "full", "time", "day", "side")}
    out = []
    for i, turn in enumerate(turns):
        at = next((j for j in range(len(turn) - 1, -1, -1) if turn[j]["kind"] in ("say", "ask") and not turn[j].get("side")), None)
        if at is not None:
            head, steps = small(turn[at]), [small(m) for j, m in enumerate(turn) if j != at]
        else:
            last = turn[-1]
            why = "in corso…" if i == len(turns) - 1 else "nessuna risposta"
            head = {**small(last), "kind": "work", "text": why, "full": why}
            steps = [small(m) for m in turn]
        out.append({**head, "steps": steps})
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
        self.cache = {}  # session -> (state of its files, its messages)
        self.extra = set()  # transcripts outside the project's folder: agents working below it, or chosen in the chat
        self.ids = {}  # conversation id -> its transcript
        self.oc = OpenCode(root, live)
        self.pi = pi_sessions.Pi(root, live, {"short": short, "full": full, "TEST": TEST, "FAIL": FAIL, "CONFUSED_FAILS": CONFUSED_FAILS})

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

    # ------------------------------------------------------------------ the whole session, for the history of the page
    def messages(self, main):
        """Every message of a session and of its subagents, oldest first, as the history lists them."""
        files = [main, *sorted((main.parent / main.stem / "subagents").glob("*.jsonl"))]
        state = tuple((str(f), f.stat().st_size, f.stat().st_mtime_ns) for f in files)
        known = self.cache.get(main.stem)
        if known and known[0] == state:
            return known[1]
        replay, found = Agents(self.root, None), []  # its own memory: reading the past must not touch the live one
        for f in files:
            for line in f.read_bytes().splitlines():
                try:
                    rec = json.loads(line)
                    events = replay.events(rec, main.stem)
                    at = datetime.datetime.fromisoformat(rec["timestamp"].replace("Z", "+00:00")).astimezone() if events else None
                except (ValueError, KeyError, TypeError, AttributeError):
                    continue
                for e in events:
                    kind = e["kind"]
                    if kind in ("end", "result") or (kind == "think" and not e["text"]):
                        continue
                    if kind == "confused":  # a live judgement on recent times: in the past only the failed action stays
                        if "id" not in e:
                            continue
                        kind = "error"
                    found.append((at, {"kind": kind, "text": e.get("text", ""), "full": e.get("full") or e.get("text", ""),
                                       "time": at.strftime("%H:%M:%S"), "day": at.strftime("%d/%m"), "side": bool(e.get("side"))}))
        out = [m for _, m in sorted(found, key=lambda x: x[0])]
        self.cache[main.stem] = (state, out)
        return out

    def page_of(self, session, until, n):
        """n messages of a conversation ending before position `until` (the latest ones without it).
        `session` is the start of a Claude id or an opencode id; empty: the conversation written last."""
        if not re.fullmatch(r"[A-Za-z0-9_-]{0,64}", session):
            return None
        other = self.oc.conversation(session) if not session or session.startswith("ses_") else None
        found = [f for f in self.dir.glob("*.jsonl") if f.stem.startswith(session)] if self.dir.is_dir() else []
        if session:
            found += [f for f in list(self.extra) if f.stem.startswith(session) and f.is_file()]
        main = max(found, key=lambda f: f.stat().st_mtime) if found and not session.startswith("ses_") else None
        pif = None if session.startswith("ses_") else self.pi.find(session)
        newest = max((x for x in (main, pif) if x), key=lambda f: f.stat().st_mtime, default=None)
        if pif and newest == pif and not (other and other[2] > pif.stat().st_mtime):
            ident, title, agent, items = self.pi.ident(pif)[:8], "", "pi", self.pi.messages(pif)
        elif other and (not main or other[2] > main.stat().st_mtime):
            ident, title, _, items = other
            agent = "opencode"
        elif main:
            ident, title, agent, items = main.stem[:8], "", "claude", self.messages(main)
        else:
            return None
        items = answers(items)
        end = len(items) if until is None else max(0, min(until, len(items)))
        start = max(0, end - n)
        return {"session": ident, "agent": agent, "title": title, "total": len(items), "start": start,
                "items": items[start:end]}

    def follow(self, ident):
        """Follow this conversation wherever its transcript is; it may not be written yet."""
        path = self.ids.get(ident)
        if not path:
            path = next(iter(self.dir.parent.glob(f"*/{ident}.jsonl")), None)
            if not path:
                return
            self.ids[ident] = path
        if path.parent != self.dir:
            self.extra.add(path)

    def transcripts(self):
        yield from self.dir.rglob("*.jsonl") if self.dir.is_dir() else []
        for main in list(self.extra):
            if main.is_file():
                yield main
                yield from (main.parent / main.stem / "subagents").glob("*.jsonl")

    def watch(self):
        while not self.live.closed:
            new = []
            for f in self.transcripts():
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
            try:
                new += self.oc.poll()  # nothing without its database
            except (sqlite3.Error, ValueError, OSError):
                pass
            try:
                new += self.pi.poll()  # nothing without its sessions folder
            except (ValueError, OSError):
                pass
            if new:
                with self.live.cond:
                    self.live.agent += new
                    self.live.cond.notify_all()
            time.sleep(0.5)


def linker(adapter, follower):
    """For the control bar: the conversation an agent is in, as the events of the page name it."""
    def chat(session, peers):
        if session["agent"] == "pi":
            known = session.get("session_id")
            if isinstance(known, str) and re.fullmatch(r"[0-9a-fA-F-]{8,64}", known) and follower.pi.follow(known):
                return known[:8]
            alone = not any(p["agent"] == "pi" and p["id"] != session["id"] and set(p["dirs"]) & set(session["dirs"]) for p in peers)
            ident = follower.pi.session_of(session["dirs"], alone)
            if ident:
                follower.pi.follow(ident)
                return ident[:8]
            return None
        if session["agent"] == "opencode":
            known = session.get("session_id")
            if isinstance(known, str) and known.startswith("ses_"):
                follower.oc.follow(known)
                return known
        try:
            pids = adapter.pids(session)
        except (AdapterError, AttributeError):  # no answer, or an adapter without pids
            return None
        if session["agent"] == "opencode":
            alone = not any(p["agent"] == "opencode" and p["id"] != session["id"] and set(p["dirs"]) & set(session["dirs"])
                            for p in peers)
            ident = follower.oc.session_of(pids, session["dirs"], alone)
            if ident:
                follower.oc.follow(ident)
            return ident
        ident = claude_sessions.session_of(pids)
        if not ident:
            return None
        follower.follow(ident)
        return ident[:8]
    return chat


def handler(live):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def answer(self, status, body, kind="application/json; charset=utf-8", extra=()):
            body = body if isinstance(body, bytes) else (body if isinstance(body, str) else json.dumps(body, ensure_ascii=False)).encode("utf-8", "replace")
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            for name, value in extra:
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(body)

        def admitted(self):
            """Every GET passes here: where it comes from, then the session. Without one the page is the password's."""
            try:
                live.access.where(self.headers)
                live.access.require(self.headers)
                return True
            except access.Refused as e:
                if e.status == 401 and self.path.split("?")[0] in ("/", "/index.html"):
                    body, policy = access.login_page()
                    self.answer(401, body, "text/html; charset=utf-8",
                                (("Content-Security-Policy", policy), ("Referrer-Policy", "no-referrer")))
                else:
                    self.answer(e.status, e.body)
                return False

        def login(self):
            try:
                size = int(self.headers.get("Content-Length") or 0)
                if not 0 < size <= access.MAX_LOGIN_BODY or not (self.headers.get("Content-Type") or "").startswith("application/json"):
                    raise access.Refused(400, "json", "richiesta non valida")
                try:
                    given = json.loads(self.rfile.read(size))["password"]
                except (ValueError, KeyError, TypeError):
                    raise access.Refused(400, "json", "richiesta non valida") from None
                cookie = live.access.login(self.headers, given)
            except access.Refused as e:
                return self.answer(e.status, e.body)
            except ValueError:
                return self.answer(400, {"error": "json", "message": "richiesta non valida"})
            self.answer(200, {"ok": True}, extra=(("Set-Cookie", cookie),))

        def reference(self):
            """What a reference of the chat stands for: its text (/ref?p=), or which of several exist (/refs?n=a&n=b)."""
            url = urllib.parse.urlsplit(self.path)
            q = urllib.parse.parse_qs(url.query)
            if url.path == "/stages":
                return self.answer(200, live.stage_list())
            if url.path == "/raw":
                found = live.refs.raw(q.get("p", [""])[0][:300])
                if not found:
                    return self.answer(404, {"error": "gone", "message": "non trovato nel progetto"})
                return self.answer(200, found[1], found[0], (("X-Content-Type-Options", "nosniff"),
                                   ("Content-Disposition", "inline"), ("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:")))
            if url.path == "/refs":
                return self.answer(200, live.refs.exists(q.get("n", [])[:60]))
            if "stamp" in q:  # has the file changed since the preview drew it?
                return self.answer(200, {"stamp": live.refs.stamp(q.get("p", [""])[0][:300])})
            found = live.refs.read(q.get("p", [""])[0][:300])
            if not found:
                return self.answer(404, {"error": "gone", "message": "non trovato nel progetto"})
            found["stamp"] = live.refs.stamp(q.get("p", [""])[0][:300])
            if found.get("html"):  # a page of the project: it opens on its own, with the css and scripts beside it
                found["site"] = "site/" + live.site_key + "/" + urllib.parse.quote(found["path"])
            self.answer(200, found, extra=(("X-Content-Type-Options", "nosniff"),))

        def site(self):
            """A page of the project with its own files, for a tab of its own. The key in the address is the permit (a page
            cannot send the session cookie); the page runs sandboxed, with no access to this one."""
            try:
                live.access.where(self.headers)
            except access.Refused as e:
                return self.answer(e.status, e.body)
            parts = self.path.split("?")[0].split("/", 3)
            if len(parts) < 4 or not secrets.compare_digest(parts[2].encode(), live.site_key.encode()):
                return self.answer(404, {"error": "gone", "message": "non trovato nel progetto"})
            found = live.refs.site(urllib.parse.unquote(parts[3]))
            if not found:
                return self.answer(404, {"error": "gone", "message": "non trovato nel progetto"})
            self.answer(200, found[1], found[0], (
                ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer"), ("Access-Control-Allow-Origin", "*"),
                ("Content-Security-Policy", "sandbox allow-scripts allow-forms allow-modals allow-popups allow-downloads")))

        def write(self):
            """A file saved from the page: from this computer or the Tailscale account, from this page, as json, with the session."""
            try:
                _, public = live.access.where(self.headers)
                live.access.same_origin(self.headers, public)
                if not (self.headers.get("Content-Type") or "").startswith("application/json"):
                    raise access.Refused(415, "type", "serve application/json")
                live.access.require(self.headers)
                size = int(self.headers.get("Content-Length") or 0)
                if not 0 < size <= WRITE_MAX:
                    raise access.Refused(413, "long", "file troppo grande per essere salvato dalla pagina")
                q = json.loads(self.rfile.read(size))
                path, text, sha = q["path"], q["text"], q["sha"]
                if not all(isinstance(x, str) for x in (path, text, sha)):
                    raise TypeError
            except access.Refused as e:
                return self.answer(e.status, e.body)
            except (ValueError, KeyError, TypeError):
                return self.answer(400, {"error": "json", "message": "richiesta non valida"})
            status, answer = live.write(path[:300], text, sha)
            self.answer(status, answer)

        def history(self):
            q = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            try:
                until = int(q["until"][0]) if "until" in q else None
                n = max(1, min(int(q.get("n", ["5"])[0]), 50))
                found = live.follower and live.follower.page_of(q.get("session", [""])[0], until, n)
            except (ValueError, OSError):
                found = None
            if not found:
                return self.send_error(404)
            body = json.dumps(found, ensure_ascii=False).encode("utf-8", "replace")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path.startswith("/site/"):
                return self.site()
            if not self.admitted():
                return
            if self.path.split("?")[0] == "/session":
                self.send_response(204)
                return self.end_headers()
            if self.path.split("?")[0] == "/view":  # what a linked computer needs to draw this project itself
                return self.answer(200, {"data": live.data, "agents": live.agents, "control": bool(live.control)})
            if self.path.split("?")[0] == "/history":
                return self.history()
            if self.path.split("?")[0] in ("/ref", "/refs", "/raw", "/stages"):
                return self.reference()
            if self.path.split("?")[0] in ("/", "/index.html"):
                nonce = secrets.token_urlsafe(16) if live.control else None
                body = page(live.data, live=True, agents=live.agents, pack=live.pack, nonce=nonce).encode("utf-8")
                self.send_response(200)
                if nonce:
                    self.send_header("Content-Security-Policy", control.csp(nonce))
                    self.send_header("Referrer-Policy", "no-referrer")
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
                # a page that slept, or lost the connection, says where it was and gets only what it missed
                at = self.headers.get("Last-Event-ID") or urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("at", [""])[0]
                if at:
                    try:
                        version, count = (int(x) for x in at.split("."))
                        seen, sent = version, min(max(count, sent), len(live.agent))
                    except ValueError:
                        seen = -1  # it does not know: the data again
                try:
                    self.wfile.write(f'id: {seen}.{sent}\nevent: hello\ndata: {{"boot": "{BOOT}.{live.token}"}}\n\n'.encode())
                    self.wfile.flush()
                    # a linked computer hears us only as long as its key is good
                    while not live.closed and (not self.headers.get(access.PEER) or live.access.peer(self.headers)):
                        with live.cond:
                            live.cond.wait_for(lambda: live.version != seen or len(live.agent) != sent, timeout=15)
                            changed, seen, data = live.version != seen, live.version, live.data
                            fresh, sent = live.agent[sent:], len(live.agent)
                        mark = f"id: {seen}.{sent}\n"
                        msg = (mark + "event: data\ndata: " + data.replace("\n", "") + "\n\n") if changed else ""
                        msg += "".join(mark + "event: agent\ndata: " + json.dumps(e, ensure_ascii=False) + "\n\n" for e in fresh)
                        msg = msg or ": keep-alive\n\n"
                        self.wfile.write(msg.encode("utf-8"))
                        self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError):
                    pass
            elif self.path.startswith("/char/") and (pack := live.pack) and self.path[6:].split("?")[0] in pack["files"]:
                file = pack["dir"] / self.path[6:].split("?")[0]
                body = file.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", mimetypes.guess_type(file.name)[0] or "application/octet-stream")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-cache")  # a pack can be recut under the same names
                self.end_headers()
                self.wfile.write(body)
            else:
                self.send_error(404)

        def do_POST(self):
            if self.path == "/login":
                return self.login()
            if self.path == "/write":
                return self.write()
            if not (live.control and self.path.startswith("/control/")):
                return self.send_error(404)
            status, answer = live.control.handle(self.path, self.headers, self.rfile.read)
            body = json.dumps(answer, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
    return H


def remote_page(view):
    """The page of a project of a linked computer: our scripts and our character, its data. (page, policy, pack)"""
    data = json.dumps(json.loads(view["data"]), ensure_ascii=False)
    agents = view.get("agents") is True
    pack = characters.current() if agents else None
    nonce = secrets.token_urlsafe(16)
    body = page(data, live=True, agents=agents, pack=pack, nonce=nonce, bar=view.get("control") is True)
    return body.encode("utf-8", "replace"), control.csp(nonce), pack


def open_project(e, gate, links):
    """A registered project, opened in the server with everything on: (it, its request handler). The chat that
    commands its agents needs a password and herdr; without them the project is still followed."""
    root = Path(e["root"])
    if not root.is_dir():
        raise SystemExit("the folder is no longer there: `remove-path` it")
    live = Live(root)
    live.access = gate
    live.agents = True
    live.follower = Agents(root, live)
    if gate.password:
        try:
            live.control = control.Control(Herdr(), root, gate)
        except AdapterError:
            pass  # no herdr here: `start` has said so
    if live.control:
        live.control.linker = linker(live.control.adapter, live.follower)

        def record(headers, what, session):  # who made the agent act: a linked computer, or someone with the password
            pid = gate.peer(headers)
            who = links.label(pid) if pid else "browser via Tailscale" if gate.where(headers)[0] == "remote" else "questo computer"
            links.record(who, root.name, what, session)
        live.control.record = record
    for work in (live.watch, live.follower.watch):
        threading.Thread(target=work, daemon=True).start()
    return live, handler(live)


def add_path(a):
    root = Path(a.path or a.root).resolve()
    if not root.is_dir():
        raise SystemExit(f"{root}: not a folder")
    try:
        export(root)  # a folder without a contract-flow workspace is refused here, with the reason
    except RuntimeError as why:
        raise SystemExit(f"{root}: {why}") from None
    new = registry.add(root)
    print(f"{'added' if new else 'already registered:'} {root}\n{len(registry.load())} projects registered (a running factory shows it within a second)")


def remove_path(a):
    root = Path(a.path or a.root).resolve()
    if not registry.remove(root):
        raise SystemExit(f"{root} is not registered (see `list`)")
    print(f"removed {root}")


def list_paths():
    entries = registry.projects()
    for e in entries.values():
        print(e["root"])
    print(f"{len(entries)} projects registered in {registry.LIST}")


def start(a):
    """Run the contract factory of this computer with every registered project."""
    if not access.load_password() and sys.stdin.isatty():
        print("The chat that writes to your agents, and the access from your other devices, need a password.")
        first = getpass.getpass("new password (Enter: start without them): ")
        if first:
            keep_password(first, getpass.getpass("again: "))

    def tailnet_urls(port):
        """The tailnet addresses `tailscale serve` already forwards to this port ([] when none, or tailscale is not there)."""
        try:
            r = subprocess.run([shutil.which("tailscale") or "tailscale", "serve", "status", "--json"], capture_output=True, text=True, timeout=10, check=True)
            web = json.loads(r.stdout).get("Web", {})
        except (OSError, subprocess.SubprocessError, ValueError):
            return []
        out = []
        for host, cfg in web.items():
            if any(h.get("Proxy", "").rstrip("/").endswith(f":{port}") for h in cfg.get("Handlers", {}).values()):
                out.append("https://" + (host[:-4] if host.endswith(":443") else host) + "/")
        return out

    def ready(url, password):
        print(f"contract factory on {url} · {len(registry.load())} projects · Ctrl-C to stop", flush=True)
        if not registry.load():
            print("none yet: go to a project folder and run `build.py add-path`", flush=True)
        if password:
            port = url.rstrip("/").rsplit(":", 1)[1]
            shared = tailnet_urls(port)
            if shared:
                print("password required. From your other devices on the tailnet: " + "  ".join(shared), flush=True)
            else:
                print(f"password required. Not shared on the tailnet yet: tailscale serve --bg --https=8443 {url.rstrip('/')}", flush=True)
        else:
            print("no password set (`build.py password`, then start again): no chat to the agents, this computer only", flush=True)
        try:
            Herdr()
        except AdapterError:
            print("herdr not found: the agents are followed, but the page cannot write to them", flush=True)
        if a.open:
            webbrowser.open(url)

    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    hub.serve(a.port or hub.PORT, open_project, remote_page, ready)


def keep_password(first, again):
    if first != again:
        raise SystemExit("the two do not match: nothing changed")
    try:
        access.save_password(first)
    except ValueError as e:
        raise SystemExit(f"password not saved: {e}")
    print(f"password saved in {access.PASSWORD_FILE}")


def set_password():
    """Ask for the password (or read it from standard input) and keep its hash."""
    if sys.stdin.isatty():
        keep_password(getpass.getpass("new password: "), getpass.getpass("again: "))
    else:
        first = sys.stdin.readline().rstrip("\r\n")
        keep_password(first, first)
    print("restart the factory to use it")


def main():
    ap = argparse.ArgumentParser(prog="contract-factory")
    ap.add_argument("cmd", nargs="?", choices=["build", "add-path", "remove-path", "list", "start", "password"], default="build")
    ap.add_argument("path", nargs="?", help="with add-path and remove-path, the project folder (default: this one)")
    ap.add_argument("--start", action="store_true", help="the same as `start`")
    ap.add_argument("--root", default=".")
    ap.add_argument("--data")
    ap.add_argument("--out")
    ap.add_argument("--port", type=int, help=f"with start, the one port of the contract factory (default {hub.PORT})")
    ap.add_argument("--open", action="store_true", help="with start, open the page in the browser")
    a = ap.parse_args()
    if a.start:
        a.cmd = "start"
    if a.path and a.cmd not in ("add-path", "remove-path"):
        ap.error(f"{a.cmd} takes no folder")
    if a.cmd == "start":
        return start(a)
    if a.cmd == "add-path":
        return add_path(a)
    if a.cmd == "remove-path":
        return remove_path(a)
    if a.cmd == "list":
        return list_paths()
    if a.cmd == "password":
        return set_password()
    if not a.out:
        ap.error("--out is required to build a snapshot")
    data = Path(a.data).read_text(encoding="utf-8") if a.data else export(Path(a.root).resolve())
    Path(a.out).write_text(page(data), encoding="utf-8")
    print(f"written {a.out}")


if __name__ == "__main__":
    main()
