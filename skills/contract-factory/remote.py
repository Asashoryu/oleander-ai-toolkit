"""The projects of a linked computer, shown by this one under /m/<computer>/p/<project>/.

Nothing the other computer sends is run here. The page is built by this computer, with its own scripts, under a
policy that runs only those; from the other one come the data of the contracts, its events and its answers, each
passed on with a content type fixed here. So whoever we can enter cannot enter us through what it shows.
The one exception is a page of their project opened on its own (`site/`): it runs, but sandboxed with no origin of ours, with no cookie, and
it can reach nothing but its own files (no other address, no form, no popup).
"""
import http.client
import re
import urllib.parse

import access
import peers
import refs

MAX_VIEW, MAX_ANSWER = 20_000_000, 2_000_000
PATH = re.compile(r"/m/([a-z0-9-]{1,60})/p/([a-z0-9-]{1,60})/([^?]*)(\?.*)?")
CONTROL = ("control/state", "control/send", "control/key")


class Remote:
    def __init__(self, links, render):
        self.links = links
        self.render = render  # view of the other computer -> (page, policy, character pack or None)
        self.packs = {}  # (computer, project) -> the character its page was drawn with

    def get(self, h, match):
        pid, project, rest, query = match.groups()
        query = query or ""
        base = f"/p/{project}/"
        link = self.links.entry(pid)
        if not link.get("key"):
            raise access.Refused(403, "unlinked", "non sei collegato a quella macchina")
        if rest == "session":
            return h.answer(204, b"")
        if rest.startswith("char/"):  # images of a character are ours, not theirs
            pack, name = self.packs.get((pid, project)), rest[5:]
            if pack and name in pack["files"]:
                kind = refs.IMAGES.get((pack["dir"] / name).suffix.lower(), "application/octet-stream")
                return h.answer(200, (pack["dir"] / name).read_bytes(), kind)
            return h.answer(404, {"error": "gone", "message": "immagine non trovata"})
        try:
            if rest in ("", "index.html"):
                view = peers.read_json(peers.call(link["url"], base + "view", key=link["key"], timeout=30), MAX_VIEW)
                page, policy, self.packs[(pid, project)] = self.render(view)
                return h.answer(200, page, "text/html; charset=utf-8",
                                (("Content-Security-Policy", policy), ("Referrer-Policy", "no-referrer")))
            if rest == "events":
                return self.stream(h, link, base + rest + query)
            if rest in ("history", "ref", "refs", "stages"):
                with peers.call(link["url"], base + rest + query, key=link["key"], timeout=30) as r:
                    return h.answer(200, r.read(MAX_ANSWER), "application/json; charset=utf-8", (("X-Content-Type-Options", "nosniff"),))
            if rest.startswith("site/"):  # a page of their project with its own files: it stays sandboxed, as they serve it
                with peers.call(link["url"], base + urllib.parse.quote(urllib.parse.unquote(rest)) + query, key=link["key"], timeout=60) as r:
                    kind = r.headers.get("Content-Type") or "application/octet-stream"
                    return h.answer(200, r.read(refs.MAX_VIEWED), kind, (
                        ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer"), ("Access-Control-Allow-Origin", "*"),
                        ("Content-Security-Policy", "sandbox allow-scripts; default-src 'self' data: blob:; connect-src 'self'; form-action 'none'")))
            if rest == "raw":
                with peers.call(link["url"], base + rest + query, key=link["key"], timeout=60) as r:
                    kind = (r.headers.get("Content-Type") or "").split(";")[0]
                    kind = kind if kind in refs.VIEWED.values() else "application/octet-stream"
                    headers = [("X-Content-Type-Options", "nosniff")]
                    if kind != "application/pdf":  # an image opened by itself must not run anything here
                        headers.append(("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'"))
                    return h.answer(200, r.read(refs.MAX_VIEWED), kind, headers)
        except peers.Unreachable as why:
            return h.answer(502, {"error": "offline", "message": f"macchina non raggiungibile: {why}"})
        except access.Refused as e:
            return h.answer(502 if e.status == 401 else e.status, e.body)  # their 401 is not our login
        except (ValueError, KeyError, TypeError, OSError, http.client.HTTPException):
            return h.answer(502, {"error": "answer", "message": "risposta non valida dall'altra macchina"})
        h.answer(404, {"error": "route", "message": "richiesta sconosciuta"})

    def stream(self, h, link, path):
        """Pass the events on as they come; a stream that ends is opened again by the page."""
        last = h.headers.get("Last-Event-ID") or ""
        extra = {"Last-Event-ID": last} if re.fullmatch(r"[0-9.-]{1,40}", last) else None
        upstream = peers.call(link["url"], path, key=link["key"], timeout=40, extra=extra)
        with upstream:
            h.send_response(200)
            h.send_header("Content-Type", "text/event-stream")
            h.send_header("Cache-Control", "no-cache")
            h.send_header("X-Content-Type-Options", "nosniff")
            h.end_headers()
            try:
                while True:
                    block = upstream.read1(65536)
                    if not block or not self.linked(link["key"]):
                        return
                    h.wfile.write(block)
                    h.wfile.flush()
            except (OSError, ValueError, http.client.HTTPException):  # cut mid-way: the other factory closed, or the network
                return
            finally:
                h.close_connection = True  # the end of the connection is how the page learns the stream ended

    def linked(self, key):
        """Whether we are still linked with this key: a stream ends when its link does."""
        return any(link.get("key") == key for link in list(self.links.links.values()))

    def post(self, h, match, body):
        pid, project, rest, _ = match.groups()
        if rest not in CONTROL:
            raise access.Refused(404, "route", "richiesta sconosciuta")
        link = self.links.entry(pid)
        if not link.get("key"):
            raise access.Refused(403, "unlinked", "non sei collegato a quella macchina")
        try:
            with peers.call(link["url"], f"/p/{project}/{rest}", key=link["key"], body=body, timeout=30) as r:
                return h.answer(200, r.read(MAX_ANSWER), "application/json; charset=utf-8", (("X-Content-Type-Options", "nosniff"),))
        except peers.Unreachable as why:
            return h.answer(502, {"error": "offline", "message": f"macchina non raggiungibile: {why}"})
        except access.Refused as e:
            return h.answer(502 if e.status == 401 else e.status, e.body)

