"""The projects of the contract factory of this computer: the folders added with `add-path`.

The list lives in the user's configuration folder, outside every repository; `start` opens all of it, and a running
factory follows its changes.
"""
import hashlib
import json
import os
import re
from pathlib import Path

LIST = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "contract-factory" / "projects.json"


def project_id(root):
    """The same project keeps its address across restarts."""
    root = Path(root)
    slug = re.sub(r"[^a-z0-9]+", "-", root.name.lower()).strip("-") or "progetto"
    return f"{slug[:40]}-{hashlib.sha1(str(root).encode('utf-8', 'surrogateescape')).hexdigest()[:6]}"


def load():
    """The registered entries. A list that cannot be understood is never overwritten."""
    try:
        text = LIST.read_text(encoding="utf-8")
    except FileNotFoundError:
        return []
    try:
        found = json.loads(text)["projects"]
        assert all(isinstance(e["root"], str) for e in found)
        return found
    except (ValueError, KeyError, TypeError, AssertionError):
        raise SystemExit(f"{LIST}: not a project list, fix or delete it") from None


def save(entries):
    LIST.parent.mkdir(parents=True, exist_ok=True)
    temp = LIST.with_suffix(".part")
    temp.write_text(json.dumps({"projects": entries}, indent=2) + "\n", encoding="utf-8")
    temp.replace(LIST)


def add(root, options):
    """Register a folder, or set its options anew. Returns whether it is new."""
    entries = load()
    rest = [e for e in entries if e["root"] != str(root)]
    save(rest + [{"root": str(root), **{k: v for k, v in options.items() if v}}])
    return len(rest) == len(entries)


def remove(root):
    entries = load()
    rest = [e for e in entries if e["root"] != str(root)]
    save(rest)
    return len(rest) < len(entries)


def projects():
    """{id: entry with id and name} of the registered folders, by name."""
    found = {project_id(e["root"]): {**e, "id": project_id(e["root"]), "name": Path(e["root"]).name} for e in load()}
    return dict(sorted(found.items(), key=lambda kv: (kv[1]["name"].lower(), kv[0])))
