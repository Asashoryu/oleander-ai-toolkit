---
name: contract-factory
description: Draw a project's contract-flow as one HTML page of nested boxes - each contract a box that opens to show it in full (Purpose, View with diagrams, clauses with verification, notes, files, tickets) with its child contracts nested inside, and chips that jump from a clause to the clauses that cover it or that it covers. Use to read the contracts of a contract-flow workspace and see how they are bound at clause level.
---

# Contract factory

Turns a contract-flow workspace into one self-contained HTML page. It reads the workspace through `contract-tools export` and never edits it.

## Run

From the project root (where the contract-flow workspace is found):

```
python3 -I <this skill>/build.py --out <file>.html
```

### Live

```
python3 -I <this skill>/build.py serve [--root DIR] [--port 8765] [--open]
```

Serves the page on `http://127.0.0.1:<port>/` (local only) and keeps it up to date while contracts change, whoever changes them (a Claude or opencode session in a terminal, an editor, a skill). Once a second it checks the workspace files (contracts, tickets, `flow.json`, `scope.txt`; not handoffs); when one changes it runs the export again and pushes the new data to every open page. It never writes to the workspace. Stop it with Ctrl-C. Run it in the background when a session works on the contracts at the same time.

On the page, live mode adds: a `LIVE` dot (red when the server is gone); a striped band with the active flow, its step, the clause and the ticket being worked on (from `flow.json`); marching ants and a spinning tag with the skill's name around that contract, clause and ticket, in both views; a `modificato ora` mark on what changed in the last 45 seconds; a toast for each change (contract or clause edited, added or removed, ticket opened, ticket log entry, flow started, stepped or stopped, lint count); and an `attività` drawer with the whole list. Clicking a toast or a feed entry jumps to the thing in the current view. Open boxes, scroll and graph focus survive each update.

`--root DIR` points at another project root; `--data FILE` draws an export already written with `contract-tools export --out FILE`. The page needs no server: open the file in a browser. Write it in a scratch folder unless the user names a place; it is a snapshot, rebuild it after the contracts change.

The export uses the `contract-tools.py` shipped with `contract-init` (tool version 21 or later), so it works on a workspace whose own copy is older.

### Following an agent (experimental)

`serve --agents [CHARACTER]` follows the **Claude Code and opencode** sessions of the project and shows them through a character with a speech bubble. Claude Code is read from `~/.claude/projects/<root>/*.jsonl`; opencode from its local database `~/.local/share/opencode/opencode.db` (read only, the latest project session and its subagents, with the recent history shown at start). A session is labeled `claude` or `opencode` above the bubble. `lupin` (the default) is drawn by the page. Any other character is a local folder `~/.local/share/contract-factory/characters/<name>/` with its images and a `character.json`: `{"states": {"idle": "idle.gif", ...}, "icon": "icon.png"}`; the states are `sleep`, `idle`, `think`, `talk`, `read`, `edit`, `work`, `test`, `pass`, `fail` (a missing state uses `idle`). The toolkit ships no images for them. `serve --help` lists the characters found. A pack may also give `confused` and `ask`; without them `think` and `talk` are used.

| State | When |
|---|---|
| think | a message of the user or the result of a tool arrived and the agent has done nothing else yet |
| talk | the agent writes a message |
| read, edit, test, work | a tool is running (it stays, without falling asleep, until the result) |
| pass, fail | a test passed; an action failed |
| confused | 2 failed actions in a row, or the same file edited 4 times in 2 minutes with no test passing |
| ask | the agent asked a question with `AskUserQuestion` (permission requests are not recognised) |
| idle, then sleep | the turn is over; asleep after 25 seconds. A session silent for 10 minutes (30 with a question) is taken as closed |

Symbols above the character (dots, question marks, exclamation mark, drop, z) show the state for every character.

## What the page shows

A warm workbench style: cream cards, 2px ink outlines, hard offset shadows, a dot grid, Space Grotesk and Space Mono (fonts, `marked` and `mermaid` load from CDNs; without network the View falls back to plain text).

- **Chinese boxes.** The top-level contracts (the roots, owners first and cross-cutting ones last) are closed boxes with their Purpose. Click a box to open it: it shows the contract in full (Purpose, View with its rendered diagrams, every clause with its verification, Notes, files, tickets) and, at the bottom, its child contracts as closed boxes nested inside it, each opening the same way. A contract with several parents appears under each of them, marked `+N padri`.
- **Clause links.** Under every clause, chips: `coperta da` (the child clauses that cover it), `copre` (the parent clauses it covers), `enforced on`, `citata in` (the Views that cite it with 🟢), and its open tickets. A chip, or a clause link in the text, opens the boxes down to that clause (inside the box you are reading when possible), scrolls to it and highlights it.
- **Graph view** (the page opens on it, framed whole). The graph is drawn as a tree: each contract sits under its main parent (the one it shares most clause links with), every subtree in its own space, with elbow lines for `implements`; four or more leaf children are stacked in columns under their parent. A contract with other parents too is marked `+N padri` and joined to them by faint dashed arcs. An arrow from each clause to every clause that covers it.
  - *Opening*: every contract starts as a small card (name, one dot per clause: red for an open ticket, yellow for one that depends on it), joined by `implements` lines. Click a card to open it to its clause rows together with every card bound to it by a clause link, so the arrows between clauses appear; one card is open at a time, so opening another closes the previous group, and clicking the open card again closes it. Click a clause to light its chain and read its text in the box at the top left; nothing moves. Esc closes the panel, or every open card. The clicked card stays still on screen while the others slide; the wheel only zooms.
  - *Broken chains*: a clause with an `open` or `rerouted` ticket turns red the covered-by edges up to the roots (solid for `code`, dashed for `contract`/`escalate`), and the clauses above it get `⚠ dipende`.
  - *Focus and panel*: the chain of the clicked clause or card lights up (blue down, tomato up, with dashes flowing along it). `leggi →` on a card opens a side panel with the whole contract, drawn as in the boxes, and slides the graph so the card stays visible beside it; the same button, now `chiudi ×`, closes the panel; links in the panel open and frame the target in the graph. `scatole →` in the panel opens the boxes; `grafo ◎` on a box comes back. Search results and links open the card, light the clause and frame them.
  - *Motion*: when live data changes, cards slide to their new place, new edges draw themselves in, removed ones fade. The chain of the clause the agent works on (from `flow.json`) flows continuously. Every live event sends a pulse that climbs from the clause to the roots (yellow, red when a ticket opens, green when it is resolved), queued one after another.
- **Search and stats.** The search box finds contracts and clauses by id or text; the strip at the top counts contracts, clauses, links, open tickets and lint problems.

## Files

| File | Role |
|---|---|
| `build.py` | Runs the export and inlines data, style and scripts into `template.html`; `serve` is the live server |
| `template.html` | Page skeleton |
| `renderer.js` | Index, markdown and diagrams, boxes, contract body, reveal of a clause, search, switch between views |
| `live.js` | Live mode: event stream, diff of two exports, agent and change marks, flow band, toasts, activity feed |
| `graph.js` | Graph view: layout by level, cards, clause edges, focus, pan/zoom |
| `style.css` | The workbench style (one light theme) |

The data format is the output of `contract-tools export`, described in the contract-flow README.
