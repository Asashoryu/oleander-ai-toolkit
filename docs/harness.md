# Harnesses

The skills are folders with a `SKILL.md` (front matter `name` and `description`), the format of the Agent Skills specification, and `contract-tools.py` is a Python script run from a shell. Any harness that reads such folders and runs shell commands can use the toolkit. What differs is where it looks for them and how a skill is called.

| Harness | Install | Where skills go | Instructions file | Call a skill | Tried |
|---|---|---|---|---|---|
| Claude Code | `setup.sh` | `~/.claude/skills` | `~/.claude/CLAUDE.md` (marked block) | `/name`, or by itself | yes |
| opencode | `setup.sh`, then `opencode/install.sh` | reads `~/.claude/skills` | `~/.config/opencode/AGENTS.md` | `/name` (made by the installer) | partly |
| Pi | `setup.sh --harness pi` | `~/.pi/agent/skills` (also reads `~/.agents/skills`) | `~/.pi/agent/AGENTS.md` (marked block) | `/skill:name`, or by itself | the factory's reader on a session file written by hand in Pi's documented format; Pi itself not run |
| Others that read `~/.agents/skills` | `setup.sh --harness agents` | `~/.agents/skills` | none | depends on the harness | no |

- `--harness all` installs for Claude Code and Pi. Pi also reads `~/.agents/skills`, so do not install both there and in `~/.pi/agent/skills`: a name found twice produces a warning and the first one wins.
- `--target DIR` overrides the harness for a folder of your choice, for a single project (`<project>/.pi/skills`, `<project>/.claude/skills`). The instructions file follows the folder (`CLAUDE.md` for `.claude`, `AGENTS.md` for `.pi`).
- Updating is the same everywhere: `setup.sh --harness <h> --update` (the same options as the install).

## What a skill assumes

- Shell commands and reading and writing files. Without them the contract tool does not run.
- The skills say "invoke with the Skill tool" and "subagent": a harness without them reads these as plain instructions (open the skill's file, do the work in the same session).
- `contract-tools.py` takes the stage in the environment variable `CONTRACT_STAGE`, which works the same in every shell.
- A small model may not load a long skill by itself: call it by name (`/skill:contract-flow` in Pi).

## The factory

`contract-factory` follows the sessions of Claude Code, opencode and Pi (the avatar, what the agent is doing, the history; the chat through herdr). For any other harness it still draws the contracts, tickets, register and stages, because those are read from the files.
