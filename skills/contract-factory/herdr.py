"""herdr adapter of the control bar: list the agents, read one screen, send text or keys.

An adapter for another terminal gives the same methods: sessions, screen, prompt, type, key, own.
pids is optional: with it the chat can tell which conversation the agent is in.
A session is {"id", "pane", "agent", "status", "title", "dirs"}: "id" never moves to another terminal,
"status" is idle, working, blocked, done or unknown, "dirs" are the folders the agent works in.
"changes" (optional) counts its changes of status, so a turn shorter than the page's polling is not missed.
"""
import json
import os
import shutil
import subprocess


class AdapterError(Exception):
    pass


class Herdr:
    name = "herdr"

    def __init__(self):
        self.bin = shutil.which("herdr") or os.environ.get("HERDR_BIN_PATH")
        if not self.bin:
            raise AdapterError("herdr not found")

    def run(self, *args):
        try:
            r = subprocess.run([self.bin, *args], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=10)
        except (OSError, subprocess.TimeoutExpired) as e:
            raise AdapterError(f"herdr {args[0]} {args[1]}: {type(e).__name__}") from None
        if r.returncode:
            try:
                why = json.loads(r.stderr or r.stdout)["error"]["message"]
            except (ValueError, KeyError, TypeError):
                why = (r.stderr or r.stdout).strip()[:300] or f"exit {r.returncode}"
            raise AdapterError(why)
        return r.stdout

    def sessions(self):
        try:
            agents = json.loads(self.run("agent", "list"))["result"]["agents"]
        except (ValueError, KeyError, TypeError):
            raise AdapterError("herdr agent list: unexpected answer") from None
        return [{"id": a["terminal_id"], "pane": a["pane_id"], "agent": a.get("agent") or "agente",
                 "status": a.get("agent_status") or "unknown", "title": a.get("terminal_title_stripped") or "", "changes": a.get("state_change_seq"),
                 "session_id": (a.get("agent_session") or {}).get("value") if (a.get("agent_session") or {}).get("kind") == "id" else None,
                 "dirs": [d for d in (a.get("cwd"), a.get("foreground_cwd")) if d]} for a in agents]

    def pids(self, s):
        """The processes in the foreground of the agent's terminal."""
        try:
            info = json.loads(self.run("pane", "process-info", "--pane", s["pane"]))["result"]["process_info"]
            return [p["pid"] for p in info["foreground_processes"]]
        except (ValueError, KeyError, TypeError):
            raise AdapterError("herdr pane process-info: unexpected answer") from None

    def screen(self, s):
        """What the terminal shows now, with its colour codes."""
        return self.run("agent", "read", s["pane"], "--source", "visible", "--format", "ansi")

    def prompt(self, s, text):
        """Write a message and submit it."""
        self.run("agent", "prompt", s["pane"], text)

    def type(self, s, text):
        """Write characters without submitting."""
        self.run("pane", "send-text", s["pane"], text)

    def key(self, s, key):
        self.run("agent", "send-keys", s["pane"], key)

    def own(self):
        """The pane this server was started from, if it is a herdr pane."""
        return os.environ.get("HERDR_PANE_ID")
