"""The contract factory of a computer: one server, one port, all the projects registered with `add-path`.

`build.py start` runs it. It asks the password, shows the projects in a side panel and serves each one under
/p/<project>/, and those of the linked computers under /m/<computer>/p/<project>/ (peers.py, remote.py). A project
added to or removed from the list while it runs appears or goes. It is the only thing to expose with `tailscale serve`.
"""
import json
import secrets
import socket
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import access
import characters
import peers
import registry
import remote
from herdr import AdapterError, Herdr

PORT = 8765
MAX_BODY = 64_000
HERE = Path(__file__).resolve().parent
RETRY = 30  # seconds before a project that did not open is tried again


class Herd:
    """What the agents of each project are doing, asked to herdr at most every two seconds."""

    def __init__(self):
        self.lock, self.at, self.found = threading.Lock(), 0, None
        try:
            self.herdr = Herdr()
        except AdapterError:
            self.herdr = None

    def sessions(self):
        with self.lock:
            if self.herdr and time.time() - self.at > 2:
                try:
                    self.found = self.herdr.sessions()
                except AdapterError:
                    self.found = None
                self.at = time.time()
            return self.found

    def of(self, root):
        """The agents working in a project, or None when it cannot be known."""
        sessions = self.sessions()
        if sessions is None:
            return None
        root = Path(root).resolve()
        inside = lambda d: Path(d).resolve() == root or root in Path(d).resolve().parents
        return [{"agent": s["agent"], "status": s["status"], "title": s["title"]}
                for s in sessions if any(inside(d) for d in s["dirs"])]


class Projects:
    """The projects open in the server, kept as the list says."""

    def __init__(self, opener):
        self.opener = opener  # entry -> (the project, its request handler); the project has close()
        self.lock = threading.RLock()
        self.open, self.failed = {}, {}  # id -> (options, project, handler) | (options, message, when)

    def sync(self):
        with self.lock:
            try:
                wanted = registry.projects()
            except SystemExit as why:  # a list being edited by hand: keep what is open
                print(why, flush=True)
                return
            options = {i: json.dumps(e, sort_keys=True) for i, e in wanted.items()}
            for ident in list(self.open):
                if options.get(ident) != self.open[ident][0]:
                    self.open.pop(ident)[1].close()
            for ident in list(self.failed):
                old, _, when = self.failed[ident]
                if options.get(ident) != old or time.time() - when > RETRY:
                    del self.failed[ident]
            for ident, e in wanted.items():
                if ident not in self.open and ident not in self.failed:
                    try:
                        self.open[ident] = (options[ident], *self.opener(e))
                        print(f"opened {e['root']}", flush=True)
                    except (Exception, SystemExit) as why:
                        self.failed[ident] = (options[ident], str(why).strip()[:300], time.time())
                        print(f"cannot open {e['root']}: {str(why).strip()[:300]}", flush=True)

    def handler(self, ident):
        with self.lock:
            return self.open[ident][2] if ident in self.open else None


def local_state(projects, herd, node):
    """This computer only: what other computers will ask too."""
    out = []
    with projects.lock:
        for ident, e in registry.projects().items():
            if ident not in projects.open and ident not in projects.failed:
                continue
            failed = projects.failed.get(ident)
            control = ident in projects.open and projects.open[ident][1].control is not None
            out.append({"id": ident, "name": e["name"], "root": e["root"], "control": control,
                        "error": failed[1] if failed else None, "agents": herd.of(e["root"])})
    return {"node": node, "protocol": peers.PROTOCOL, "projects": out}


def page():
    nonce = secrets.token_urlsafe(16)
    policy = (f"default-src 'none'; script-src 'nonce-{nonce}'; style-src 'unsafe-inline' https://fonts.googleapis.com; "
              "font-src https://fonts.gstatic.com; connect-src 'self'; frame-src 'self'; img-src data:; base-uri 'none'; "
              "form-action 'none'; frame-ancestors 'self' http://127.0.0.1:* http://localhost:*")
    text = (HERE / "hub.html").read_text(encoding="utf-8")  # from disk: a change needs only a reload
    return text.replace("__ICON__", access.icon()).replace("__NONCE__", nonce), policy


def handler(gate, projects, herd, links, far):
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

        def inside(self, method):
            """Hand a request under /p/<project>/ to that project's own handler. False when there is none."""
            parts = self.path.split("/", 3)
            project = projects.handler(parts[2]) if len(parts) == 4 and parts[1] == "p" else None
            if not project:
                return False
            # the same connection and headers, seen by the project as its own root
            self.path, self.__class__ = "/" + parts[3], project
            getattr(self, method)()
            return True

        def own(self, bare):
            """A linked computer sees and commands the projects of this one, and nothing else: no chains."""
            if self.headers.get(access.PEER) and not (bare.startswith("/p/") or bare in ("/api/local/state", "/api/unpair")):
                raise access.Refused(403, "local", "tra macchine si chiedono solo i progetti locali")

        def do_GET(self):
            bare = self.path.split("?")[0]
            try:
                gate.where(self.headers)
                if bare == "/api/hub":
                    return self.answer(200, {"hub": 1})
                site = bare.split("/")[1:4:2] == ["p", "site"] and bare.count("/") > 4  # a project's page: its key is the permit
                if not site:
                    gate.require(self.headers)
                self.own(bare)
                if bare.startswith("/m/"):
                    match = remote.PATH.fullmatch(self.path)
                    if not match:
                        raise access.Refused(404, "route", "richiesta sconosciuta")
                    return far.get(self, match)
            except access.Refused as e:
                if e.status == 401 and e.body["error"] == "login" and (bare in ("/", "/index.html") or bare[:3] in ("/p/", "/m/") and bare.endswith("/")):
                    body, policy = access.login_page()
                    return self.answer(401, body, "text/html; charset=utf-8",
                                       (("Content-Security-Policy", policy), ("Referrer-Policy", "no-referrer")))
                return self.answer(e.status, e.body)
            if bare in ("/", "/index.html"):
                body, policy = page()
                return self.answer(200, body, "text/html; charset=utf-8",
                                   (("Content-Security-Policy", policy), ("Referrer-Policy", "no-referrer")))
            if bare == "/session":
                return self.answer(204, b"")
            if bare in ("/api/local/state", "/api/state"):
                projects.sync()
                state = local_state(projects, herd, links.name)
                if bare == "/api/state":  # our own page: also the linked computers, and what the settings show
                    state.update(character=characters.chosen(), characters=characters.names(),
                                 machines=links.listing(), found=links.discovered(), password=bool(gate.password), url=peers.own_url(links.port),
                                 port=links.port)
                return self.answer(200, state)
            if not self.inside("do_GET"):
                self.answer(404, {"error": "gone", "message": "questo progetto non è aperto"})

        def body(self, limit):
            size = int(self.headers.get("Content-Length") or 0)
            if not 0 <= size <= limit or not (self.headers.get("Content-Type") or "").startswith("application/json"):
                raise access.Refused(400, "json", "richiesta non valida")
            return self.rfile.read(size)

        def asked(self):
            found = json.loads(self.body(access.MAX_LOGIN_BODY * 2) or b"{}")
            if not isinstance(found, dict):
                raise ValueError
            return found

        def from_page(self):
            """A change asked by our own page: from it, with a session if there is a password, never by a linked computer."""
            _, public = gate.where(self.headers)
            gate.same_origin(self.headers, public)
            gate.require(self.headers)
            if self.headers.get(access.PEER):
                raise access.Refused(403, "local", "le impostazioni si cambiano solo da questa macchina")

        def mine(self):
            """A change asked by our page where a password guards the factory."""
            self.from_page()
            if not gate.password:
                raise access.Refused(403, "nopassword", "imposta una password (`build.py password`) e riavvia")

        def do_POST(self):
            path = self.path.split("?")[0]
            try:
                if path == "/login" or path.startswith(("/p/", "/m/")) and path.endswith("/login"):
                    return self.answer(200, {"ok": True}, extra=(("Set-Cookie", gate.login(self.headers, self.asked()["password"])),))
                if path == "/api/pair":
                    q = self.asked()
                    return self.answer(200, links.accept(self.headers, q["password"], q.get("port")))
                if path == "/api/unpair":
                    gate.where(self.headers)
                    pid = gate.peer(self.headers)
                    if not pid:
                        raise access.Refused(401, "key", "chiave non più valida")
                    links.forgotten(pid)
                    return self.answer(200, {"ok": True})
                if path == "/api/settings":
                    self.from_page()
                    try:
                        characters.choose(str(self.asked()["character"]))
                    except ValueError as why:
                        raise access.Refused(400, "character", str(why)) from None
                    return self.answer(200, {"ok": True})
                if path.startswith("/api/peers/"):
                    self.mine()
                    q, what = self.asked(), path[len("/api/peers/"):]
                    if what == "add":
                        links.connect(peers.check_link(q["url"]), q["password"])
                    elif what == "password":
                        links.connect(links.entry(str(q["id"]))["url"], q["password"])
                    elif what == "remove":
                        links.unlink(str(q["id"]))
                    elif what == "rename":
                        links.rename(str(q["id"]), q["name"])
                    else:
                        raise access.Refused(404, "route", "richiesta sconosciuta")
                    return self.answer(200, {"ok": True})
                self.own(path)
                if path.startswith("/m/"):
                    match = remote.PATH.fullmatch(self.path)
                    if not match:
                        raise access.Refused(404, "route", "richiesta sconosciuta")
                    self.mine()
                    return far.post(self, match, self.body(MAX_BODY))
            except access.Refused as e:
                return self.answer(e.status, e.body)
            except (ValueError, KeyError, TypeError):
                return self.answer(400, {"error": "json", "message": "richiesta non valida"})
            if not self.inside("do_POST"):  # the project checks origin and session before it does anything
                self.answer(404, {"error": "route", "message": "richiesta sconosciuta"})
    return H


def serve(port, opener, render, ready=None):
    """Run the server until stopped. `opener(entry, access, links)` opens a project, `render(view)` draws the page of
    a project of another computer, `ready(url, password)` is called once."""
    password = access.load_password()
    tail = None
    if password:
        try:
            tail = access.tailnet()  # lets `tailscale serve` through; nothing is exposed until the user runs it
        except SystemExit:
            pass
    gate = access.Access(port, password, tail)
    node = tail["name"].split(".")[0] if tail else socket.gethostname()
    links = peers.Peers(gate, port, node)
    gate.peers = links
    projects = Projects(lambda e: opener(e, gate, links))
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", port), handler(gate, projects, Herd(), links, remote.Remote(links, render)))
    except OSError as e:
        raise SystemExit(f"cannot listen on port {port}: {e.strerror or e} (a contract factory already running?)") from None
    srv.daemon_threads = True
    projects.sync()

    def watch():
        while True:
            time.sleep(1)
            projects.sync()
    threading.Thread(target=watch, daemon=True).start()
    threading.Thread(target=links.watch, daemon=True).start()
    if ready:
        ready(f"http://127.0.0.1:{port}/", password)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
