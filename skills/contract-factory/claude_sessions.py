"""Which Claude Code conversation a process is running, so the agent chosen in the chat has its own messages.

Claude Code writes ~/.claude/sessions/<pid>.json for every running process, with the id of its conversation.
It is an internal file, not a documented interface: everything that depends on its format is here, and
when it cannot be read the page says that the conversation is not available. Only that .json is opened.
"""
import json
import re
from pathlib import Path


def session_of(pids, home=None):
    """The conversation id of the first of these processes that is a Claude Code session, else None."""
    folder = (home or Path.home() / ".claude") / "sessions"
    for pid in pids:
        try:
            d = json.loads((folder / f"{int(pid)}.json").read_text(encoding="utf-8"))
            sid = d["sessionId"]
            if d["pid"] == pid and re.fullmatch(r"[0-9a-fA-F-]{8,64}", sid):
                return sid
        except (OSError, ValueError, KeyError, TypeError):
            continue
    return None
