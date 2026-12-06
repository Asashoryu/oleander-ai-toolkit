"""The other computers this contract factory is linked to, over Tailscale (docs/contract-factory-multimacchina.md).

A link has two directions, each with its own random key:
- `key`: given to us by the other computer, once we typed its password. With it we see and command its sessions;
- `granted`: the hash of the key we gave it, once it typed ours. It dies with our password.
Passwords are never stored. A computer is only ever one of the owner's own machines on the tailnet: the address typed,
and the address a caller is answered at, are checked against `tailscale status`, so a password is sent nowhere else.
"""
import hashlib
import http.client
import json
import os
import re
import secrets
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from access import PEER, Refused

CONFIG = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "contract-factory"
FILE = CONFIG / "peers.json"
LOG = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local" / "state") / "contract-factory" / "commands.log"
PROTOCOL = 1  # computers with another number do not understand each other
POLL, TIMEOUT = 3, 6
USUAL_PORT = 8443  # where `tailscale serve` is told to expose a factory
SEARCH_EVERY = 10  # looks, between two searches for factories on the other machines
MAX_STATE = 1_000_000


# --------------------------------------------------------------------------- the tailnet
_cache = {}


def _tailscale(*args):
    now = time.time()
    if args not in _cache or now - _cache[args][0] > 10:
        try:
            r = subprocess.run([shutil.which("tailscale") or "tailscale", *args], capture_output=True, text=True, timeout=10, check=True)
            _cache[args] = (now, json.loads(r.stdout or "{}"))
        except (OSError, subprocess.SubprocessError, ValueError):
            _cache[args] = (now, None)
    return _cache[args][1]


def machines(online=False):
    """{full name: [addresses]} of the other machines of the owner on the tailnet (tagged ones carry no owner)."""
    try:
        status = _tailscale("status", "--json")
        mine = status["Self"]["UserID"]
        return {p["DNSName"].rstrip(".").lower(): list(p.get("TailscaleIPs") or [])
                for p in (status.get("Peer") or {}).values()
                if p.get("UserID") == mine and not p.get("Tags") and p.get("DNSName") and (p.get("Online") or not online)}
    except (KeyError, TypeError, AttributeError):
        return {}


def address(host, port):
    return f"https://{host}" + ("" if port == 443 else f":{port}")


def own_url(port):
    """The address `tailscale serve` gives to the factory listening on this port, or None."""
    try:
        status = _tailscale("serve", "status", "--json")
        for where, web in (status.get("Web") or {}).items():
            host, _, public = where.rpartition(":")
            proxy = ((web.get("Handlers") or {}).get("/") or {}).get("Proxy") or ""
            if re.fullmatch(rf"(http://)?(127\.0\.0\.1|localhost):{port}/?", proxy) and status["TCP"][public].get("HTTPS"):
                return address(host.lower(), int(public))
    except (KeyError, TypeError, ValueError, AttributeError):
        pass
    return None


def check_link(text):
    """The address typed for another computer, made canonical; refused unless it is one of the owner's machines."""
    text = str(text).strip()
    try:
        u = urllib.parse.urlsplit(text if "://" in text else "https://" + text)
        host, port = (u.hostname or "").rstrip("."), u.port or 443
    except ValueError:
        raise Refused(400, "link", "link non valido") from None
    if u.scheme != "https" or u.username or u.password:
        raise Refused(400, "link", "serve il link https che dà `tailscale serve`")
    known = machines()
    full = next((name for name, ips in known.items() if host in (name, name.split(".")[0], *ips)), None)
    if not full:
        raise Refused(400, "link", "non è una tua macchina della tailnet (controlla il nome, o che sia accesa almeno una volta)")
    return address(full, port)


def caller(headers):
    """The full name of the machine a request forwarded by `tailscale serve` comes from, or None."""
    ip = (headers.get("X-Forwarded-For") or "").split(",")[-1].strip()
    return next((name for name, ips in machines().items() if ip in ips), None)


# --------------------------------------------------------------------------- calls to another computer
class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):  # a password or a key goes to the address checked, nowhere else
        return None


_open = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect).open


class Unreachable(Exception):
    pass


def call(url, path, key=None, body=None, timeout=TIMEOUT, extra=None):
    """An open response. Refused when the other computer says no, Unreachable when it does not answer."""
    headers = {"Origin": url, **(extra or {})}
    if key:
        headers[PEER] = key
    if body is not None:
        headers["Content-Type"] = "application/json"
        body = body if isinstance(body, bytes) else json.dumps(body).encode("utf-8")
    try:
        return _open(urllib.request.Request(url + path, data=body, headers=headers), timeout=timeout)
    except urllib.error.HTTPError as e:
        try:
            answer = json.loads(e.read(100_000))
            code, message = str(answer["error"]), str(answer["message"])[:300]
        except (ValueError, KeyError, TypeError, OSError):
            if e.code in (502, 503, 504):
                raise Unreachable("la contract factory di quella macchina non risponde") from None
            code, message = "http", f"errore {e.code}"
            answer = {}
        raise Refused(e.code, code, message, {k: v for k, v in answer.items() if k in ("wait", "screen")}) from None
    except (OSError, ValueError, http.client.HTTPException) as e:
        reason = getattr(e, "reason", e)
        raise Unreachable(str(reason)[:200]) from None


def read_json(response, limit):
    with response:
        try:
            raw = response.read(limit + 1)
        except http.client.HTTPException:
            raise ValueError("risposta interrotta") from None
    if len(raw) > limit:
        raise ValueError("risposta troppo grande")
    found = json.loads(raw)
    if not isinstance(found, dict):
        raise ValueError("risposta non valida")
    return found


def text(value, limit=200):
    return value[:limit] if isinstance(value, str) else ""


def clean_projects(state):
    """What another computer says of its projects, kept only in the shape the page expects."""
    out = []
    for p in (state.get("projects") or [])[:100]:
        if not (isinstance(p, dict) and re.fullmatch(r"[a-z0-9-]{1,60}", str(p.get("id")))):
            continue
        agents = p.get("agents")
        if isinstance(agents, list):
            agents = [{k: text(a.get(k)) for k in ("agent", "status", "title")} for a in agents[:20] if isinstance(a, dict)]
        else:
            agents = None
        out.append({"id": p["id"], "name": text(p.get("name"), 80), "root": text(p.get("root"), 300),
                    "control": p.get("control") is True, "error": text(p.get("error"), 300) or None, "agents": agents})
    return out


# --------------------------------------------------------------------------- the links
def ident(host):
    slug = re.sub(r"[^a-z0-9]+", "-", host.split(".")[0].lower()).strip("-") or "macchina"
    return f"{slug[:40]}-{hashlib.sha1(host.encode()).hexdigest()[:6]}"


def sha(key):
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


class Peers:
    def __init__(self, gate, port, node):
        self.gate, self.port, self.node = gate, port, node
        self.lock = threading.RLock()
        self.seen = {}  # id -> what the last look found
        self.looking = set()
        self.found, self.searching = {}, False  # address -> name of the factories seen on the tailnet
        try:
            found = json.loads(FILE.read_text(encoding="utf-8"))
            self.links, self.me, self.goodbye = dict(found["peers"]), str(found.get("me") or ""), list(found.get("goodbye") or [])
        except FileNotFoundError:
            self.links, self.me, self.goodbye = {}, "", []
        except (ValueError, KeyError, TypeError):
            raise SystemExit(f"{FILE}: not a list of linked computers, fix or delete it") from None

    def save(self):
        FILE.parent.mkdir(parents=True, exist_ok=True)
        temp = FILE.with_suffix(".part")
        with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
            json.dump({"me": self.me, "peers": self.links, "goodbye": self.goodbye}, f, indent=2)
        temp.chmod(0o600)
        temp.replace(FILE)

    @property
    def name(self):
        return self.me or self.node

    def entry(self, pid):
        with self.lock:
            if pid not in self.links:
                raise Refused(404, "gone", "quella macchina non è più in elenco")
            return dict(self.links[pid])

    def grants(self, link):
        """Whether the key we gave still opens: it dies when our password changes."""
        return bool(link.get("granted") and self.gate.password and link.get("granted_pw") == self.gate.password[0].hex())

    def granted(self, key):
        """The id of the computer a key was given to, or None."""
        digest = sha(key)
        with self.lock:
            return next((pid for pid, link in self.links.items()
                         if self.grants(link) and secrets.compare_digest(link["granted"], digest)), None)

    def label(self, pid):
        with self.lock:
            return self.links.get(pid, {}).get("name") or pid

    def link(self, url, **change):
        """Create or change the entry of the computer at this address."""
        host = urllib.parse.urlsplit(url).hostname
        pid = ident(host)
        with self.lock:
            link = self.links.setdefault(pid, {"name": host.split(".")[0], "url": url})
            link.update(url=url, **change)
            self.goodbye = [g for g in self.goodbye if g["url"] != url]
            self.save()
        return pid

    # -------------------------------------------------------------- asked from our page
    def connect(self, url, password):
        """Type the password of another computer: it gives us a key, and lists us as waiting for ours."""
        mine = own_url(self.port)
        if not mine:
            raise Refused(409, "expose", f"prima esponi questa factory: tailscale serve --bg --https=8443 http://127.0.0.1:{self.port}")
        try:
            answer = read_json(call(url, "/api/pair", body={"password": str(password), "port": urllib.parse.urlsplit(mine).port or 443},
                                    timeout=15), 10_000)
            key = answer["key"]
            assert isinstance(key, str) and 20 <= len(key) <= 200
        except Unreachable as why:
            raise Refused(502, "offline", f"non raggiungibile: {why}") from None
        except (ValueError, KeyError, AssertionError, OSError):
            raise Refused(502, "answer", "risposta non valida: è una contract factory della stessa versione?") from None
        pid = self.link(url, key=key, revoked=False)
        self.seen.pop(pid, None)
        self.look(pid)
        return pid

    def unlink(self, pid):
        with self.lock:
            link = self.entry(pid)
            del self.links[pid]  # what we granted is closed from this moment
            self.seen.pop(pid, None)
            if link.get("key"):
                self.goodbye.append({"url": link["url"], "key": link["key"]})
            self.save()
        threading.Thread(target=self.farewell, daemon=True).start()

    def rename(self, pid, name):
        name = " ".join(str(name).split())[:40]
        with self.lock:
            if pid == "self":
                self.me = name
            elif name:
                self.entry(pid)
                self.links[pid]["name"] = name
            self.save()

    # -------------------------------------------------------------- asked by another computer
    def accept(self, headers, given, port):
        """The other computer typed our password: give it a key and list it."""
        kind, public = self.gate.where(headers)
        if kind != "remote":
            raise Refused(403, "where", "il collegamento passa solo da Tailscale")
        self.gate.same_origin(headers, public)
        host = caller(headers)
        if not host:
            raise Refused(403, "machine", "non riconosco la macchina che chiama tra le tue della tailnet")
        if not self.gate.password:
            raise Refused(404, "nopassword", "quella macchina non ha una password")
        self.gate.check_password(kind, given)
        if not (isinstance(port, int) and 0 < port < 65536):
            raise Refused(400, "json", "richiesta non valida")
        key = secrets.token_urlsafe(32)
        pid = self.link(address(host, port), granted=sha(key), granted_pw=self.gate.password[0].hex(), revoked=False)
        self.record(self.label(pid), "-", "collegata", "-")
        return {"key": key, "name": self.name, "protocol": PROTOCOL}

    def forgotten(self, pid):
        """The other computer unlinked us."""
        with self.lock:
            self.record(self.label(pid), "-", "scollegata", "-")
            self.links.pop(pid, None)
            self.seen.pop(pid, None)
            self.save()

    # -------------------------------------------------------------- looking at the others
    def farewell(self):
        """Tell the computers we unlinked, now or when they come back."""
        with self.lock:
            waiting = list(self.goodbye)
        for g in waiting:
            try:
                call(g["url"], "/api/unpair", key=g["key"], body={}).close()
            except Unreachable:
                continue
            except Refused:
                pass  # it does not know the key any more
            with self.lock:
                if g in self.goodbye:
                    self.goodbye.remove(g)
                    self.save()

    def look(self, pid):
        with self.lock:
            link = self.links.get(pid)
            if not link or not link.get("key"):
                return
            url, key = link["url"], link["key"]
        found = dict(self.seen.get(pid) or {"projects": []})
        try:
            state = read_json(call(url, "/api/local/state", key=key), MAX_STATE)
            if state.get("protocol") != PROTOCOL:
                found = {"online": True, "error": "versione diversa: aggiorna il toolkit su entrambe", "projects": []}
            else:
                found = {"online": True, "error": None, "projects": clean_projects(state)}
        except Unreachable:
            found.update(online=False, error=None)
        except Refused as why:
            if why.body.get("error") == "key":  # unlinked there, or its password changed
                with self.lock:
                    if self.links.get(pid, {}).get("key") == key:
                        self.links[pid].update(key=None, revoked=True)
                        self.save()
                self.seen.pop(pid, None)
                return
            found = {"online": True, "error": why.body.get("message"), "projects": []}
        except (ValueError, OSError):
            found = {"online": True, "error": "risposta non valida", "projects": []}
        with self.lock:
            if self.links.get(pid, {}).get("key") == key:
                self.seen[pid] = found

    def search(self):
        """Ask each of the owner's machines that is on whether a contract factory answers there. Nothing is sent
        but the question; linking still takes that computer's password."""
        own = own_url(self.port)
        ports = {USUAL_PORT, urllib.parse.urlsplit(own).port or 443} if own else {USUAL_PORT}
        found = {}

        def ask(host, port):
            url = address(host, port)
            try:
                if read_json(call(url, "/api/hub", timeout=TIMEOUT), 1000).get("hub") == 1:
                    found[url] = host.split(".")[0]
            except (Unreachable, Refused, ValueError, OSError):
                pass
        try:
            asking = [threading.Thread(target=ask, args=(host, port), daemon=True) for host in machines(online=True) for port in ports]
            for t in asking:
                t.start()
            for t in asking:
                t.join(TIMEOUT + 2)
            self.found = dict(found)
        finally:
            self.searching = False

    def discovered(self):
        """The factories seen that are not in the list yet."""
        with self.lock:
            linked = {urllib.parse.urlsplit(link["url"]).hostname for link in self.links.values()}
        return sorted(({"url": url, "name": name} for url, name in self.found.items()
                       if urllib.parse.urlsplit(url).hostname not in linked), key=lambda f: f["name"])

    def watch(self):
        """Look at every linked computer, each on its own, so that one that is off delays nobody."""
        def one(pid):
            try:
                self.look(pid)
            finally:
                self.looking.discard(pid)
        turn = 0
        while True:
            with self.lock:
                due = [pid for pid, link in self.links.items() if link.get("key") and pid not in self.looking]
            for pid in due:
                self.looking.add(pid)
                threading.Thread(target=one, args=(pid,), daemon=True).start()
            if self.gate.password and turn % SEARCH_EVERY == 0 and not self.searching:
                self.searching = True
                threading.Thread(target=self.search, daemon=True).start()
            if self.goodbye and turn % 10 == 0:
                threading.Thread(target=self.farewell, daemon=True).start()
            turn += 1
            time.sleep(POLL)

    def listing(self):
        """Every linked computer, as our page shows it."""
        out = []
        with self.lock:
            for pid, link in self.links.items():
                out_way, in_way = bool(link.get("key")), self.grants(link)
                state = "linked" if out_way and in_way else "out" if out_way else "waiting" if in_way else "again"
                seen = self.seen.get(pid) or {}
                out.append({"id": pid, "name": link.get("name") or pid, "url": link["url"], "state": state,
                            "online": seen.get("online"), "error": seen.get("error"), "projects": seen.get("projects") or []})
        return sorted(out, key=lambda m: (m["name"].lower(), m["id"]))

    # -------------------------------------------------------------- what others asked us to do
    def record(self, who, project, what, session):
        """One line for each command that reached an agent, and for each link made or ended."""
        try:
            LOG.parent.mkdir(parents=True, exist_ok=True)
            with os.fdopen(os.open(LOG, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600), "a") as f:
                f.write(json.dumps({"when": time.strftime("%Y-%m-%d %H:%M:%S"), "from": who, "project": project,
                                    "what": what, "session": session}, ensure_ascii=False) + "\n")
        except OSError as e:
            print("command log:", e, flush=True)
