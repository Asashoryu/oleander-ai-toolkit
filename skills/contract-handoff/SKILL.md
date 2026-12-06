---
name: contract-handoff
description: Record where a contract-flow session stopped, as a handoff file in the workspace's handoff folder, so a new session can resume it. Use when the user stops the flow, when the project is stable, or when the user asks for a handoff of contract work.
---

# Contract handoff

Adapted from Matt Pocock's `handoff` skill, kept unchanged in [references/mattpocock-handoff.md](references/mattpocock-handoff.md). Same purpose (a fresh agent continues the work), with these changes:

| Matt Pocock's | Here |
|---|---|
| Saves to the OS temporary folder, never the workspace | Saves to `<workspace>/handoff/`, where `/contract-flow` step 1 reads it |
| Free-form summary | Fixed sections about the flow's state |
| Arguments describe the next session | Same; they tailor "Next" |

## Before starting

Find the workspace through the `Contract-flow workspace:` line in `CLAUDE.md`/`AGENTS.md`. If the line is missing, ask the user for the path. Never write the handoff anywhere else.

## Write the file

Quote a clause only with `contract-tools quote`. After the file is written, run `contract-tools flow stop`.

Before writing it, apply *tertium non datur*: invoke `off-contract`, so that every decision, requirement or idea discussed in this session is in a contract or in `off_contract/`. Whatever is in neither is recorded now, never left to this handoff or to the conversation. The handoff only points to where each one is.

Run `contract-tools handoff --stopped-at "<step and number>" --why "<user stopped | project stable | blocked>" --summary "<a free description of the session>" --decisions "<...>" --next "<...>" --skills "<...>"` from the project root. The tool writes `<workspace>/handoff/<YYYY-MM-DD-HHMM>.md` (never overwriting an earlier one: the most recent file is the one read on resume) and fills Scope from `scope.txt`, Off contract from `off_contract/` and Tickets from the ticket files itself. `--since "YYYY-MM-DD HH:MM"` sets where the session began (default: the last handoff).

The handoff is **free** around the register, and **tied** to it where the register speaks. Before writing it, invoke `off-contract` so that each entry the session touched has its `Done` and `Todo` written in the entry: that is the source of truth of what was handled and what is left, and the handoff does not copy it. You write the free parts. The sections, in order:

1. **Stopped at**: the flow step reached (name and number), and why it stopped (user stopped, project stable, blocked).
2. **Session** (`--summary`): a free description of what was done in the session, in your words, as long as it needs to be. It may tell what the register does not hold: how the work went, what was tried, why a path was taken, what surprised you, what the user cares about.
3. **Scope**: contracts changed and files touched in the session, as paths. This is the scope of the next parity check.
4. **Off contract**: written by the tool: **only the entries touched in this session**, each as a link to its file with type, status and the last event. The ones still `open` and untouched are only named. Never write their content here.
5. **Tickets**: open tickets by direction (`code`, `contract`, `escalate`) and any `rerouted`, each as its path. Do not copy their content.
6. **Decisions**: choices of the way of working that no contract or entry records (the Mr. Wolf mode, sequential or parallel). A decision about the project is not written here: it is in a contract or in the register.
7. **Next** (`--next`): what `/contract-flow` should offer first on resume, and your suggestions for the next session. Name the entries to take up, by their names. If the user passed arguments, tailor this to them.
8. **Suggested skills**: which skills the next session should invoke with the Skill tool.

## Rules

- Do not duplicate what is already in contracts, tickets, commits or diffs. Reference them by path.
- Redact secrets, credentials and personal data.
- Report the path of the file written.
