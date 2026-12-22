"""The references an agent writes in the chat (a contract, `contract#clause`, a file, `file:12`), turned into the text
the page shows as a preview.

An agent may write them as a markdown link, in backticks or bare, with a path relative to the project, to the contracts
folder or absolute, so every form is understood here and the answer is always the file's path under the project root.
Every file inside the project is served, hidden folders, keys and environment files included: nothing is excluded by
name. Only what lies outside the project root is never reached.
"""
import hashlib
import mimetypes
import os
import shutil
import re
import urllib.parse
from pathlib import Path

MAX_BYTES = 300_000
MAX_LINES = 4000
VIEWED = {".pdf": "application/pdf",
          ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"}  # shown by the browser or in the page
IMAGES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
          ".bmp": "image/bmp", ".ico": "image/x-icon", ".avif": "image/avif", ".svg": "image/svg+xml"}  # shown in an <img>, where no script runs
VIEWED.update(IMAGES)
MAX_VIEWED = 40_000_000
TAIL = re.compile(r"(?:#L?(\d+)(?:-L?\d+)?|:(\d+)(?::\d+)?|#([\w-]+))$")


def split(ref):
    """(path or id, line, clause) from "src/a.py:12", "a.md#L3", "contract#clause", "a.md#clause"."""
    ref = str(ref).strip().strip("`").split("?")[0]
    if ref.lower().startswith("file://"):  # the links of the terminal replies are absolute addresses
        ref = urllib.parse.unquote(ref[7:])
    line = clause = None
    m = TAIL.search(ref)
    if m and m.start() > 0:
        ref = ref[:m.start()]
        line = int(m.group(1) or m.group(2)) if (m.group(1) or m.group(2)) else None
        clause = m.group(3)
    return ref, line, clause


class Refs:
    def __init__(self, root, workspace, contracts):
        """contracts: function returning the contracts of the last export ([{id, path}])."""
        self.root, self.ws, self.contracts = Path(root).resolve(), Path(workspace).resolve(), contracts

    def find(self, name):
        """The file a name stands for, or None. Never outside the project."""
        name, _, _ = split(name)
        if not name:
            return None
        bare = name[:-3] if name.endswith(".md") and "/" not in name else name
        for c in self.contracts():
            if c["id"] == bare:
                return (self.root / c["path"]).resolve()
        tries = []
        p = Path(name)
        if p.is_absolute():
            tries.append(p)
        else:
            tries += [self.root / p, self.ws / p]
            tries += [self.root / c["path"] for c in self.contracts() if c["path"].endswith("/" + name.lstrip("./"))][:1]
        for t in tries:
            try:
                real = t.resolve()
                rel = real.relative_to(self.root)
            except (OSError, ValueError):
                continue
            if real.is_file() or real.is_dir():
                return real
        return None

    def listing(self, name):
        """The entries of a folder, or the files a pattern like `src/*.py` matches; None if it is neither."""
        name, _, _ = split(name)
        names = []
        if any(ch in name for ch in "*?["):
            base = name.lstrip("/")
            try:
                names = [p for p in sorted(self.root.glob(base))][:500]
            except (ValueError, OSError):
                return None
            if not names:
                return None
        return names or None

    def raw(self, ref):
        """(content type, bytes) of a PDF, Word or image file inside the project, or None."""
        real = self.find(ref)
        if not real or not real.is_file() or real.suffix.lower() not in VIEWED or real.stat().st_size > MAX_VIEWED:
            return None
        try:
            return VIEWED[real.suffix.lower()], real.read_bytes()
        except OSError:
            return None

    def site(self, rel):
        """(content type, bytes) of a file of the project for a page opened on its own: an html with its css, scripts and
        images. A folder gives its index.html. Never outside the project."""
        try:
            real = (self.root / rel.lstrip("/")).resolve()
            relpath = real.relative_to(self.root)
            if real.is_dir():
                real = real / "index.html"
                relpath = real.relative_to(self.root)
            if not real.is_file() or real.stat().st_size > MAX_VIEWED:
                return None
            kind = mimetypes.guess_type(real.name)[0] or "application/octet-stream"
            if real.suffix.lower() in (".js", ".mjs"):
                kind = "text/javascript"
            if kind.startswith("text/") or kind in ("application/json", "image/svg+xml"):
                kind += "; charset=utf-8"
            return kind, real.read_bytes()
        except (OSError, ValueError):
            return None

    def write(self, ref, text, sha):
        """Overwrites a text file of the project with `text`, if it is still the one the writer read (`sha` is the hash of what it read).
        {"ok", "sha"} or {"error": "gone" | "notext" | "conflict", "message"}. The file keeps its line endings and its mode."""
        real = self.find(ref)
        if not real or not real.is_file():
            return {"error": "gone", "message": "il file non c'è più nel progetto"}
        try:
            raw = real.read_bytes()
        except OSError as e:
            return {"error": "gone", "message": f"non riesco a leggerlo: {e.strerror or e}"}
        if b"\0" in raw[:8000] or len(raw) > MAX_BYTES or len(raw.split(b"\n")) > MAX_LINES:
            return {"error": "notext", "message": "non è un file di testo che la pagina possa riscrivere per intero"}
        now = hashlib.sha1(raw).hexdigest()
        if now != sha:
            return {"error": "conflict", "sha": now, "message": "il file è cambiato mentre lo modificavi"}
        data = text.replace("\r\n", "\n")
        if b"\r\n" in raw:
            data = data.replace("\n", "\r\n")
        out = data.encode("utf-8")
        tmp = real.with_name(f".{real.name}.cf-tmp")
        try:
            tmp.write_bytes(out)
            shutil.copymode(real, tmp)
            os.replace(tmp, real)
        except OSError as e:
            tmp.unlink(missing_ok=True)
            return {"error": "gone", "message": f"non riesco a scriverlo: {e.strerror or e}"}
        return {"ok": True, "sha": hashlib.sha1(out).hexdigest()}

    def folder(self, title, paths):
        out = []
        for p in paths[:500]:
            try:
                rel = p.resolve().relative_to(self.root)
            except (OSError, ValueError):
                continue
            if not (p.is_file() or p.is_dir()):
                continue
            out.append({"name": p.name if "*" not in title else rel.as_posix(), "path": rel.as_posix(), "dir": p.is_dir()})
        parent = Path(title).parent.as_posix() if "*" not in title and title not in (".", "") else None
        return {"kind": "folder", "title": title, "path": title, "entries": out, "parent": parent if parent not in (None, ".") else (None if title in (".", "") else "."), "cut": len(paths) > 500}

    def stamp(self, ref):
        """Changes whenever the file (or the folder's list, or the files a pattern matches) changes; "0" when there is none."""
        try:
            real = self.find(ref)
            if real:
                st = real.stat()
                return f"{st.st_mtime_ns}.{st.st_size}"
            matches = self.listing(ref)
            return "0" if matches is None else str(hash(tuple((m.name, m.stat().st_mtime_ns) for m in matches)))
        except OSError:
            return "0"

    def exists(self, names):
        return {n: bool(self.find(n) or self.listing(n)) for n in names}

    def read(self, ref):
        """The preview, or None when the reference stands for nothing readable."""
        _, line, clause = split(ref)
        real = self.find(ref)
        if not real:
            matches = self.listing(ref)
            if matches is None:
                return None
            return self.folder(split(ref)[0], matches)
        if real.is_dir():
            return self.folder(real.relative_to(self.root).as_posix() or ".", sorted(real.iterdir(), key=lambda p: (p.is_file(), p.name.lower())))
        if real.suffix.lower() in VIEWED:
            size = real.stat().st_size
            kind = "image" if real.suffix.lower() in IMAGES else real.suffix.lower()[1:]
            return {"path": real.relative_to(self.root).as_posix(), "title": real.name, "kind": kind if size <= MAX_VIEWED else "toolarge",
                    "raw": "raw?p=" + urllib.parse.quote(real.relative_to(self.root).as_posix()), "text": ""}
        try:
            if real.stat().st_size > MAX_BYTES * 4:
                return {"path": str(real.relative_to(self.root)), "title": real.name, "kind": "toolarge", "text": ""}
            raw = real.read_bytes()
        except OSError:
            return None
        if b"\0" in raw[:8000]:
            return {"path": str(real.relative_to(self.root)), "title": real.name, "kind": "binary", "text": ""}
        text = raw.decode("utf-8", "replace")
        lines = text.split("\n")
        cut = len(lines) > MAX_LINES or len(raw) > MAX_BYTES
        if cut:
            text = "\n".join(lines[:MAX_LINES])[:MAX_BYTES]
        cid = next((c["id"] for c in self.contracts() if (self.root / c["path"]).resolve() == real), None)
        return {"path": str(real.relative_to(self.root)), "title": cid or real.name, "kind": "contract" if cid else "file",
                "contract": cid, "markdown": real.suffix.lower() in (".md", ".markdown"), "html": real.suffix.lower() in (".html", ".htm"), "text": text,
                "line": line, "clause": clause, "cut": cut, "sha": hashlib.sha1(raw).hexdigest(), "editable": not cut}
