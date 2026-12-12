"""Follows the Pi (pi-coding-agent) conversations of a project, read only.

Pi writes every session as JSONL under ~/.pi/agent/sessions/--<path>--/<timestamp>_<id>.jsonl (the folder is the working
directory without its leading separator, with / \\ : turned into -; PI_CODING_AGENT_SESSION_DIR moves it). The first line
is the header ({"type":"session","id","cwd"}); each following line is an entry, and a "message" entry holds a user,
assistant or toolResult message (documented in Pi's docs/session-format.md and message-types.md).
Everything that depends on that format is here. The events are the same as those of the Claude Code and opencode followers.
"""
import datetime
import json
import os
import re
import time
from pathlib import Path

ID = re.compile(r"^[0-9T:.\-Z]+_([0-9a-fA-F-]{8,64})\.jsonl$")


def sessions_dir():
    return Path(os.environ.get("PI_CODING_AGENT_SESSION_DIR") or Path.home() / ".pi" / "agent" / "sessions")


def folder_of(cwd):
    """The folder Pi keeps the sessions of a working directory in."""
    return sessions_dir() / ("--" + re.sub(r"[/\\:]", "-", str(cwd).lstrip("/\\")) + "--")


class Pi:
    def __init__(self, root, live, tools):
        """tools: the helpers of the page (short, full, tool_line, TEST, FAIL, CONFUSED_FAILS) given by build.py."""
        self.root, self.live, self.t = Path(root).resolve(), live, tools
        self.dir = folder_of(self.root)
        self.pos, self.calls, self.fails, self.cache = {}, {}, {}, {}
        self.extra = set()  # conversations chosen in the chat that run in another folder

    # ------------------------------------------------------------------ one entry of a file -> events
    def events(self, rec, session):
        out = []
        if rec.get("type") != "message":
            return out
        m = rec.get("message") or {}
        role, content = m.get("role"), m.get("content")
        short, full = self.t["short"], self.t["full"]
        if role == "user":
            said = content if isinstance(content, str) else " ".join(b.get("text", "") for b in content or [] if isinstance(b, dict))
            if said.strip():
                out.append({"kind": "prompt"})
        elif role == "assistant":
            for b in content or []:
                kind = b.get("type")
                if kind == "thinking" and b.get("thinking"):
                    out.append({"kind": "think", "text": short(b["thinking"]), "full": full(b["thinking"])})
                elif kind == "text" and (b.get("text") or "").strip():
                    out.append({"kind": "say", "text": short(b["text"]), "full": full(b["text"])})
                elif kind == "toolCall":
                    out += self.call(b)
            if m.get("stopReason") in ("stop", "length", "aborted"):
                out.append({"kind": "end"})
            elif m.get("stopReason") == "error":
                why = m.get("errorMessage") or "errore"
                out += [{"kind": "error", "text": short(why, 100), "full": full(why)}, {"kind": "end"}]
        elif role == "toolResult":
            out.append(self.result(m, session))
        for e in out:
            e.update(session=session[:8], side=False, time=time.strftime("%H:%M:%S"), ts=time.time(), agent="pi")
        return out

    def call(self, b):
        name, inp, ident = (b.get("name") or ""), b.get("arguments") or {}, b.get("id")
        short, full = self.t["short"], self.t["full"]
        path = inp.get("path") or inp.get("file_path") or ""
        rel = ""
        if path:
            try:
                rel = str(Path(path).resolve().relative_to(self.root))
            except (ValueError, OSError):
                rel = path
        if name == "bash":
            command = inp.get("command", "")
            test = bool(self.t["TEST"].search(command))
            if test:
                self.calls[ident] = True
            return [{"kind": "tool", "id": ident, "tool": name, "text": short(command), "file": rel, "test": test, "full": full(command)}]
        verb = {"read": "legge", "write": "scrive", "edit": "modifica", "ls": "legge", "find": "cerca", "grep": "cerca"}.get(name)
        text = f"{verb} {rel or inp.get('pattern', '')}".strip() if verb else short(f"{name} {json.dumps(inp, ensure_ascii=False)}", 100)
        return [{"kind": "tool", "id": ident, "tool": name, "text": text, "file": rel, "test": False, "full": full(text)}]

    def result(self, m, session):
        c = m.get("content")
        c = c if isinstance(c, str) else " ".join(x.get("text", "") for x in c or [] if isinstance(x, dict))
        ident = m.get("toolCallId")
        test = self.calls.pop(ident, False)
        who = session
        short, full = self.t["short"], self.t["full"]
        if m.get("isError") or (test and self.t["FAIL"].search(c or "")):
            self.fails[who] = self.fails.get(who, 0) + 1
            kind = "confused" if self.fails[who] >= self.t["CONFUSED_FAILS"] else "error"
            return {"kind": kind, "id": ident, "text": short(c, 100), "test": test, "full": full(c)}
        self.fails[who] = 0
        if not test:
            return {"kind": "result", "id": ident}
        lines = (c or "").strip().splitlines()
        return {"kind": "pass", "id": ident, "text": short(lines[-1] if lines else "ok", 100), "full": full(c)}

    # ------------------------------------------------------------------ files
    @staticmethod
    def ident(path):
        m = ID.match(path.name)
        return m.group(1) if m else path.stem

    def files(self):
        yield from sorted(self.dir.glob("*.jsonl")) if self.dir.is_dir() else []
        for f in list(self.extra):
            if f.is_file():
                yield f

    def poll(self):
        """The new events of every conversation of the project; a file seen for the first time is read from its end (or
        from its last events when it is being written right now)."""
        new = []
        for f in self.files():
            try:
                size = f.stat().st_size
            except OSError:
                continue
            session = self.ident(f)
            if f not in self.pos:
                self.pos[f] = size
                if time.time() - f.stat().st_mtime < 120:
                    with f.open("rb") as fh:
                        fh.seek(max(0, size - 200_000))
                        tail = fh.read().splitlines()[1:]
                    last = []
                    for line in tail:
                        try:
                            last = self.events(json.loads(line), session) or last
                        except (ValueError, AttributeError):
                            pass
                    new += last[-1:]
                continue
            if size <= self.pos[f]:
                continue
            with f.open("rb") as fh:
                fh.seek(self.pos[f])
                chunk = fh.read()
            cut = chunk.rfind(b"\n") + 1  # a half-written line waits
            self.pos[f] += cut
            for line in chunk[:cut].splitlines():
                try:
                    new += self.events(json.loads(line), session)
                except (ValueError, AttributeError):
                    pass
        return new

    # ------------------------------------------------------------------ history of the page
    def messages(self, path):
        """Every message of a conversation, oldest first, as the history lists them."""
        try:
            state = (path.stat().st_size, path.stat().st_mtime_ns)
        except OSError:
            return []
        known = self.cache.get(path)
        if known and known[0] == state:
            return known[1]
        replay = Pi(self.root, None, self.t)  # its own memory: reading the past must not touch the live one
        found, session = [], self.ident(path)
        for line in path.read_bytes().splitlines():
            try:
                rec = json.loads(line)
                events = replay.events(rec, session)
                at = datetime.datetime.fromisoformat(rec["timestamp"].replace("Z", "+00:00")).astimezone() if events else None
            except (ValueError, KeyError, TypeError, AttributeError):
                continue
            for e in events:
                kind = e["kind"]
                if kind in ("end", "result"):
                    continue
                if kind == "confused":
                    if "id" not in e:
                        continue
                    kind = "error"
                found.append({"kind": kind, "text": e.get("text", ""), "full": e.get("full") or e.get("text", ""),
                              "time": at.strftime("%H:%M:%S"), "day": at.strftime("%d/%m"), "side": False})
        self.cache[path] = (state, found)
        return found

    def find(self, prefix):
        """The file of the conversation whose id starts with `prefix` (the latest written when empty), or None."""
        files = [f for f in self.files() if self.ident(f).startswith(prefix)]
        return max(files, key=lambda f: f.stat().st_mtime) if files else None

    # ------------------------------------------------------------------ which conversation an agent is in
    def follow(self, ident):
        """Follow a conversation wherever it runs (a folder other than the project's)."""
        for f in sessions_dir().glob(f"*/*_{ident}.jsonl"):
            if f.parent != self.dir:
                self.extra.add(f)
            return True
        return False

    def session_of(self, dirs, alone):
        """The conversation of a Pi agent working in one of these folders: the latest written there. None when another Pi agent
        shares the folder (it would be a guess)."""
        if not alone:
            return None
        best = None
        for d in dirs:
            for f in (folder_of(d).glob("*.jsonl") if folder_of(d).is_dir() else []):
                if best is None or f.stat().st_mtime > best.stat().st_mtime:
                    best = f
        return self.ident(best) if best else None
