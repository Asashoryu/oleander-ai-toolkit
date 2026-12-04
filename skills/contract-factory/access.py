"""Who may use the live server.

Two ways in, nothing else (also against DNS rebinding, where a web site points its own name at 127.0.0.1):
- local: Host 127.0.0.1 or localhost, no proxy header;
- Tailscale (when a password is set): through `tailscale serve`, on any of its ports, under a name or address of this
  machine, by the account that owns it. Funnel (the public internet) and tagged devices carry no account.

When a password is set (`build.py password`) every page, stream and request also needs a session, opened by typing
it; it is required for the chat to the agents. A linked computer (peers.py) comes the Tailscale way and shows its key instead. Only its scrypt hash is stored, outside the repository.
A short password is guessable, so wrong ones lock the door for longer and longer.
"""
import hashlib
import hmac
import json
import os
import secrets
import shutil
import subprocess
import threading
import time
import urllib.parse
from pathlib import Path

PASSWORD_FILE = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "contract-factory" / "password"
PROXY = ("forwarded", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "x-real-ip", "via")
MIN_PASSWORD, MAX_LOGIN_BODY = 5, 1024
PEER = "X-CF-Peer"  # the header carrying the key of a linked computer
FREE_TRIES, FIRST_LOCK, LONGEST_LOCK = 5, 60, 3600
SESSION_SECONDS = 7 * 24 * 3600


class Refused(Exception):
    def __init__(self, status, code, message, extra=None):
        super().__init__(message)
        self.status, self.body = status, {"error": code, "message": message, **(extra or {})}


def scrypt(password, salt):
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2 ** 14, r=8, p=1)


def save_password(password, path=PASSWORD_FILE):
    if len(password) < MIN_PASSWORD:
        raise ValueError(f"at least {MIN_PASSWORD} characters")
    salt = secrets.token_bytes(16)
    path.parent.mkdir(parents=True, exist_ok=True)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        f.write(f"scrypt${salt.hex()}${scrypt(password, salt).hex()}\n")
    path.chmod(0o600)


def load_password(path=PASSWORD_FILE):
    """(salt, hash), or None when no password is set. A file that cannot be understood stops the server."""
    try:
        text = path.read_text(encoding="utf-8").strip()
    except FileNotFoundError:
        return None
    try:
        kind, salt, digest = text.split("$")
        assert kind == "scrypt"
        return bytes.fromhex(salt), bytes.fromhex(digest)
    except (ValueError, AssertionError):
        raise SystemExit(f"{path}: not a password file, set it again with `build.py password`") from None


def tailnet():
    """The names and addresses of this machine on its tailnet, and the account that owns it."""
    try:
        r = subprocess.run([shutil.which("tailscale") or "tailscale", "status", "--json"],
                           capture_output=True, text=True, timeout=10, check=True)
        status = json.loads(r.stdout)
        me = status["Self"]
        full = me["DNSName"].rstrip(".").lower()
        names = {full, full.split(".")[0]} | {f"[{ip}]" if ":" in ip else ip for ip in me["TailscaleIPs"]}
        login = status["User"][str(me["UserID"])]["LoginName"]
        if not full or not login:
            raise ValueError
        return {"name": full, "names": names, "login": login}
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError):
        raise SystemExit("--tailscale: cannot read this machine's name and account from `tailscale status --json`") from None


def host_name(host):
    """The name in a Host header, without the port."""
    host = (host or "").strip().lower()
    if host.startswith("["):
        return host[:host.find("]") + 1]
    return host.rsplit(":", 1)[0]


class Access:
    def __init__(self, port, password=None, tail=None):
        self.password, self.tail = password, tail
        self.local = {f"127.0.0.1:{port}", f"localhost:{port}"}
        self.cookie = f"cf_session_{port}"  # cookies are shared by the ports of a host: one name per server
        self.lock = threading.Lock()
        self.sessions = {}  # token -> when it ends; kept in memory: a restart asks the password again
        self.peers = None  # the linked computers, when there is a factory to link
        self.tries = {}  # "local" | "remote" -> [wrong passwords, locked until]

    # ------------------------------------------------------------------ where a request comes from
    def where(self, headers):
        """("local" | "remote", the address the browser used), or raises."""
        names = {k.lower() for k in headers.keys()}
        host = headers.get("Host") or ""
        proxied = bool(names & set(PROXY)) or any(n.startswith("tailscale-") for n in names)
        if not proxied and host in self.local:
            return "local", host
        if proxied and self.tail and hmac.compare_digest(
                (headers.get("Tailscale-User-Login") or "").encode("utf-8"), self.tail["login"].encode("utf-8")):
            if host_name(host) in self.tail["names"]:
                return "remote", host
            public = headers.get("X-Forwarded-Host") or ""
            if host in self.local and host_name(public) in self.tail["names"]:
                return "remote", public
        raise Refused(403, "where", "indirizzo non ammesso: solo da questo computer"
                      + (" o dal tuo account Tailscale" if self.tail else ""))

    def same_origin(self, headers, public):
        if headers.get("Origin") not in ("http://" + public, "https://" + public):
            raise Refused(403, "origin", "richiesta non partita da questa pagina")

    # ------------------------------------------------------------------ sessions
    def token(self, headers):
        for part in (headers.get("Cookie") or "").split(";"):
            name, _, value = part.strip().partition("=")
            if name == self.cookie:
                return value
        return ""

    def peer(self, headers):
        """The id of the linked computer making a request with its key, or None."""
        key = headers.get(PEER)
        if not (key and self.peers) or self.where(headers)[0] != "remote":
            return None
        return self.peers.granted(key)

    def logged(self, headers):
        if headers.get(PEER):  # a request with a key is as good as its key
            return bool(self.peer(headers))
        if not self.password:
            return True
        with self.lock:
            return self.sessions.get(self.token(headers), 0) > time.time()

    def require(self, headers):
        if not self.logged(headers):
            if headers.get(PEER):
                raise Refused(401, "key", "chiave non più valida: ricollega le macchine")
            raise Refused(401, "login", "serve la password")

    def login(self, headers, given):
        """Open a session: returns the Set-Cookie value, or raises."""
        kind, public = self.where(headers)
        self.same_origin(headers, public)
        if not self.password:
            raise Refused(404, "nopassword", "nessuna password impostata")
        self.check_password(kind, given)
        with self.lock:
            now = time.time()
            self.sessions = {t: end for t, end in self.sessions.items() if end > now}
            token = secrets.token_urlsafe(32)
            self.sessions[token] = now + SESSION_SECONDS
        secure = "; Secure" if kind == "remote" and headers.get("X-Forwarded-Proto") == "https" else ""
        return f"{self.cookie}={token}; Path=/; HttpOnly; SameSite=Strict{secure}"

    def check_password(self, kind, given):
        """Raises unless the password is right; wrong ones lock the door for longer and longer."""
        salt, digest = self.password
        with self.lock:  # one guess at a time, so parallel requests cannot slip past the lock
            wrong, until = self.tries.get(kind, (0, 0))
            now = time.time()
            if now < until:
                wait = int(until - now) + 1
                raise Refused(429, "locked", f"troppi tentativi: riprova tra {wait} secondi", {"wait": wait})
            if not hmac.compare_digest(scrypt(str(given), salt), digest):
                wrong += 1
                lock = min(LONGEST_LOCK, FIRST_LOCK * 2 ** (wrong - FREE_TRIES)) if wrong >= FREE_TRIES else 0
                self.tries[kind] = (wrong, now + lock)
                raise Refused(403, "password", "password sbagliata" + (f": bloccato per {lock} secondi" if lock else ""),
                              {"wait": lock})
            self.tries.pop(kind, None)


def icon():
    """The icon of the browser tab, written into the page."""
    svg = (Path(__file__).resolve().parent / "icon.svg").read_text(encoding="utf-8").strip()
    return "data:image/svg+xml," + urllib.parse.quote(svg)


LOGIN_PAGE = """<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Contract factory</title>
<link rel="icon" type="image/svg+xml" href="__ICON__">
<style>
body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px; box-sizing: border-box;
  background: #FFF3DC radial-gradient(rgba(29,29,27,.18) 1px, transparent 1.2px) 0 0 / 22px 22px; color: #141414; font: 15px system-ui, sans-serif; }
form { width: min(340px, 100%); box-sizing: border-box; padding: 22px; background: #FFFCF4; border: 2px solid #141414; border-radius: 14px; box-shadow: 8px 8px 0 #141414; }
h1 { margin: 0 0 4px; font-size: 19px; } p { margin: 0 0 14px; }
input, button { box-sizing: border-box; width: 100%; font: inherit; font-size: 16px; padding: 10px 12px; border: 2px solid #141414; border-radius: 8px; }
input { background: #fff; margin-bottom: 10px; }
button { background: #FFC93C; font-weight: 700; cursor: pointer; } button:disabled { opacity: .5; cursor: default; }
#why { min-height: 20px; margin: 10px 0 0; color: #B3261E; font-size: 14px; }
</style></head><body>
<form role="dialog" aria-labelledby="t">
<h1 id="t">Contract factory</h1><p>Inserisci la password per entrare.</p>
<input id="pw" type="password" autocomplete="current-password" aria-label="password" required autofocus>
<button>Entra</button><p id="why" role="alert"></p>
</form>
<script nonce="__NONCE__">
const form = document.querySelector("form"), pw = document.getElementById("pw"), go = form.querySelector("button"), why = document.getElementById("why");
form.addEventListener("submit", async e => {
  e.preventDefault(); go.disabled = true; why.textContent = "";
  try {
    const r = await fetch("login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw.value }) });
    if (r.ok) return location.reload();
    why.textContent = (await r.json()).message || "errore " + r.status;
  } catch { why.textContent = "il server non risponde"; }
  go.disabled = false; pw.select();
});
</script></body></html>
"""


def login_page():
    """(page, Content-Security-Policy): nothing of the project is in it."""
    nonce = secrets.token_urlsafe(16)
    policy = (f"default-src 'none'; script-src 'nonce-{nonce}'; style-src 'unsafe-inline'; connect-src 'self'; "
              "img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self' http://127.0.0.1:* http://localhost:*")
    return LOGIN_PAGE.replace("__ICON__", icon()).replace("__NONCE__", nonce), policy
