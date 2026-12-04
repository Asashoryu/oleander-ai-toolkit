"""The control bar (`--control`): which agent may be commanded, and what may be sent.

Whoever gets this far can make the agent act and approve its permissions, so every request must pass access.py
(this computer or the owner's Tailscale account, and the password), come from the page itself (Origin) and be JSON.
Targets are only the agents working in the project folder (or the one of --pane). A key, or text written
without submitting, is sent only if the screen is still the one the user saw (Esc is always sent).
Terminal-specific code lives in the adapter (herdr.py).
"""
import hashlib
import json
import re
import threading
from pathlib import Path

from access import Refused

# keys the page may send; the single characters answer menus and are written as text
KEYS = ("up", "down", "left", "right", "enter", "esc", "tab", "shift+tab", "space", "backspace")
CHARS = "123456789yn"
MAX_TEXT, MAX_BODY = 8000, 64_000
CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f-\x9f]")


def csp(nonce):
    """With the bar on, a script injected through the text of a contract must not run: it could command the agent."""
    cdn = "https://cdn.jsdelivr.net/npm/"
    return "; ".join([
        "default-src 'none'",
        f"script-src 'nonce-{nonce}' {cdn}marked@12.0.2/ {cdn}mermaid@10.9.1/ {cdn}mammoth@1.8.0/",
        "frame-src 'self'",
        "object-src 'none'",
        "style-src 'unsafe-inline' https://fonts.googleapis.com",
        "font-src https://fonts.gstatic.com data:",
        "img-src 'self' data:",
        "connect-src 'self'",
        "base-uri 'none'",
        "form-action 'none'",
        # other pages of this computer may show the visualizer in a panel (ovis does); web sites may not
        "frame-ancestors 'self' http://127.0.0.1:* http://localhost:*",
    ])


def clean(text, submit):
    text = str(text).replace("\r\n", "\n").replace("\r", "\n")
    text = CONTROL_CHARS.sub("", text)
    if not submit:  # a new line or a tab would act as Enter or move the selection
        text = text.replace("\n", " ").replace("\t", " ")
    return text


def digest(screen):
    return hashlib.sha1("\n".join(line.rstrip() for line in screen.splitlines()).encode("utf-8")).hexdigest()[:16]


class Control:
    def __init__(self, adapter, root, access, pane=None):
        if not access.password:
            raise ValueError("the control needs a password")
        self.adapter, self.root, self.access = adapter, Path(root).resolve(), access
        self.lock = threading.Lock()  # one check-and-send at a time
        self.record = None  # (headers, what, session id): told of every command that reached the agent
        self.linker = None  # (session, all sessions) -> id of its conversation as the page's events carry it, or None
        self.only = None
        if pane:
            found = [s for s in adapter.sessions() if s["pane"] == pane]
            if not found:
                raise SystemExit(f"--pane {pane}: {adapter.name} lists no agent there")
            self.only = found[0]["id"]

    # ------------------------------------------------------------------ who may ask
    def check(self, headers):
        _, public = self.access.where(headers)
        self.access.same_origin(headers, public)
        if not (headers.get("Content-Type") or "").startswith("application/json"):
            raise Refused(415, "type", "serve application/json")
        self.access.require(headers)

    # ------------------------------------------------------------------ to whom
    def inside(self, folder):
        p = Path(folder).resolve()
        return p == self.root or self.root in p.parents

    def sessions(self):
        found = self.adapter.sessions()
        if self.only:
            return [s for s in found if s["id"] == self.only]
        return [s for s in found if any(self.inside(d) for d in s["dirs"])]

    def target(self, ident):
        for s in self.sessions():
            if s["id"] == ident:
                return s
        raise Refused(404, "gone", "l'agente scelto non c'è più")

    def screen(self, s):
        text = self.adapter.screen(s)
        return {"id": s["id"], "text": text, "hash": digest(text)}

    def unchanged(self, s, seen):
        now = self.screen(s)
        if now["hash"] != seen:
            raise Refused(409, "changed", "la schermata è cambiata: controllala e ripeti", {"screen": now})

    # ------------------------------------------------------------------ requests
    def state(self, q):
        sessions, own = self.sessions(), self.adapter.own()
        listed = [{"id": s["id"], "pane": s["pane"], "agent": s["agent"], "status": s["status"],
                   "title": s["title"], "changes": s.get("changes"), "own": s["pane"] == own} for s in sessions]
        if self.linker:  # "chat" is present only when the page follows conversations
            for entry, s in zip(listed, sessions):
                entry["chat"] = self.linker(s, sessions)
        out = {"adapter": self.adapter.name, "screen": None, "sessions": listed}
        chosen = next((s for s in sessions if s["id"] == q.get("id")), None)
        if chosen and (q.get("screen") or chosen["status"] == "blocked"):
            out["screen"] = self.screen(chosen)
        return out

    def send(self, q):
        submit = bool(q.get("submit"))
        text = clean(q.get("text", ""), submit)
        if not text.strip():
            raise Refused(400, "empty", "non c'è testo da inviare")
        if len(text) > MAX_TEXT:
            raise Refused(400, "long", f"testo oltre {MAX_TEXT} caratteri")
        with self.lock:
            s = self.target(q.get("id"))
            if submit:
                if s["status"] == "blocked":  # the Enter of a message would answer the pending request
                    raise Refused(409, "blocked", "l'agente aspetta una risposta: rispondi nel riquadro")
                self.adapter.prompt(s, text)
            else:
                self.unchanged(s, q.get("seen"))
                self.adapter.type(s, text)
        return {"ok": True}

    def press(self, q):
        key = q.get("key")
        if key not in KEYS and not (isinstance(key, str) and len(key) == 1 and key in CHARS):
            raise Refused(400, "badkey", "tasto non previsto")
        with self.lock:
            s = self.target(q.get("id"))
            if key != "esc":  # Esc only declines or interrupts, and must work while the screen moves
                self.unchanged(s, q.get("seen"))
            if key in KEYS:
                self.adapter.key(s, key)
            else:
                self.adapter.type(s, key)
        return {"ok": True}

    def handle(self, path, headers, read):
        """One POST under /control/: returns (status, body)."""
        try:
            self.check(headers)
            size = int(headers.get("Content-Length") or 0)
            if not 0 <= size <= MAX_BODY:
                raise Refused(413, "long", "richiesta troppo grande")
            try:
                q = json.loads(read(size) or b"{}")
                assert isinstance(q, dict)
            except (ValueError, AssertionError):
                raise Refused(400, "json", "richiesta non valida") from None
            route = {"/control/state": self.state, "/control/send": self.send, "/control/key": self.press}.get(path)
            if not route:
                raise Refused(404, "route", "richiesta sconosciuta")
            answer = route(q)
            if self.record and path != "/control/state":
                what = f"tasto {q.get('key')}" if path == "/control/key" else "messaggio" if q.get("submit") else "testo senza Invio"
                self.record(headers, what, str(q.get("id"))[:80])
            return 200, answer
        except Refused as e:
            return e.status, e.body
        except Exception as e:  # the adapter failed: tell the page, keep serving
            return 502, {"error": "adapter", "message": str(e)[:300]}
