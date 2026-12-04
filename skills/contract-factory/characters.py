"""The character that stands for the agents: one choice for this computer, made in the settings of the factory.

"lupin" is drawn in live.js; any other character is a local folder of images (not part of the toolkit) with a
character.json: {"states": {state: file}, "icon": file}.
"""
import json
from pathlib import Path

import registry

DEFAULT = "lupin"
CHARACTERS = Path.home() / ".local/share/contract-factory/characters"
SETTINGS = registry.LIST.with_name("settings.json")


def names():
    return [DEFAULT] + sorted(p.parent.name for p in CHARACTERS.glob("*/character.json") if p.parent.name != DEFAULT)


def pack(name):
    """The pack of a character, with only the files that exist; None for the built-in one."""
    if name == DEFAULT:
        return None
    if name not in names():
        raise ValueError(f"personaggio sconosciuto: {name}")
    folder = CHARACTERS / name
    try:
        found = json.loads((folder / "character.json").read_text(encoding="utf-8"))
        wanted = {*found["states"].values(), found["icon"]}
        files = {f for f in wanted if Path(f).name == f and (folder / f).is_file()}
    except (OSError, KeyError, TypeError, AttributeError, ValueError):
        raise ValueError(f"personaggio {name}: character.json non leggibile") from None
    if wanted - files:
        raise ValueError(f"personaggio {name}: mancano {', '.join(sorted(wanted - files))}")
    return {"name": name, "states": found["states"], "icon": found["icon"], "files": files, "dir": folder}


def chosen():
    """The name chosen on this computer; the default when none was, or the chosen one no longer works."""
    try:
        name = json.loads(SETTINGS.read_text(encoding="utf-8"))["character"]
        pack(name)
        return name
    except (OSError, KeyError, TypeError, ValueError):
        return DEFAULT


def current():
    return pack(chosen())


def choose(name):
    pack(name)  # one that cannot be drawn is not saved
    SETTINGS.parent.mkdir(parents=True, exist_ok=True)
    temp = SETTINGS.with_suffix(".part")
    temp.write_text(json.dumps({"character": name}) + "\n", encoding="utf-8")
    temp.replace(SETTINGS)
