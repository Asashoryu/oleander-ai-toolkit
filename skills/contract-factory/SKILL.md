---
name: contract-factory
description: Draw a project's contract-flow as one HTML page of nested boxes - each contract a box that opens to show it in full (Purpose, View with diagrams, clauses with verification, notes, files, tickets) with its child contracts nested inside, and chips that jump from a clause to the clauses that cover it or that it covers. Use to read the contracts of a contract-flow workspace and see how they are bound at clause level.
---

# Contract factory

Turns a contract-flow workspace into one self-contained HTML page. It reads the workspace through `contract-tools export`; the live page can also write a text file of the project (see **Writing**).

## Run

From the project root (where the contract-flow workspace is found):

```
python3 -I <this skill>/build.py --out <file>.html
```

### Live

```
cd <project folder>
python3 -I <this skill>/build.py add-path                 register this folder (or `add-path <folder>`)
python3 -I <this skill>/build.py start [--open]           the contract factory with all registered projects
python3 -I <this skill>/build.py list                                          what is registered
python3 -I <this skill>/build.py remove-path [<folder>]                        take a folder out
```

There is **one contract factory per computer, on one port** (8765, `--port`). `start` (or `--start`) runs it in the foreground until Ctrl-C, with every folder registered by `add-path`; a folder added or removed while it runs appears or goes within a second. **Every project has everything on**: its agents are followed with a character, and the page can write to them (this needs a password, which `start` asks for the first time in a terminal, and [herdr](https://herdr.dev); without them the project is still shown and followed). The list is `~/.config/contract-factory/projects.json`, each computer's own. `add-path` refuses a folder without a contract-flow workspace. When the user asks to open the contract factory on a project, register it, and start the factory (in the background) unless it is already running.

The page at `http://127.0.0.1:8765/` shows one project at full width. The `☰` button in its header shows the boxes of the projects, each headed by the name of its machine beside a dot of that machine's colour and with nothing behind them, over the page below the header, which does not move, with their agents' states as herdr reports them (lavora, aspetta te, ha finito; `!` on a project, and on the button, when one waits); it stays open while you move between projects, until `☰`, Esc or, on a narrow screen, a click outside. Alt+W opens and closes it; Alt+1…9 opens the project with that number, Alt+D the previous one, Alt+F the next, also while typing in the page; `⚙` at the right of the header opens the settings, which choose the character of the agents among those of this computer (`lupin` by default), list these shortcuts and turn the animations of the panel and of the change of project on or off (on by default, whatever the system asks: many Linux desktops report reduced motion). Projects are loaded ahead and kept (up to 9), asleep while out of sight, so moving between them is immediate and finds each as it was left. Each project is shown under `/p/<project>/`. A project that cannot be opened says why in the panel and is tried again every 30 seconds. A project of a computer without password or herdr is read only. One password and one session cover them all. A changed password, or an updated toolkit, takes a restart of `start`.

Each project's page is kept up to date while its contracts change, whoever changes them (a Claude, opencode or Pi session in a terminal, an editor, a skill). Once a second it checks the workspace files (contracts, tickets, `flow.json`, `scope.txt`; not handoffs); when one changes it runs the export again and pushes the new data to every open page. It never writes to the workspace (the agent you command can).

On the page, live mode adds: a `LIVE` dot (red when the server is gone); marching ants and a spinning tag with the skill's name around the contract, clause and ticket being worked on (from `flow.json`), in both views; a `modificato ora` mark on what changed in the last 45 seconds; a pulse on the graph from what changed (red when a ticket opens, green when one is resolved). There is no list of changes: the stages (`stages/`) hold the persistent record. Open boxes, scroll and graph focus survive each update.

`--root DIR` points at another project root; `--data FILE` draws an export already written with `contract-tools export --out FILE`. The page needs no server: open the file in a browser. Write it in a scratch folder unless the user names a place; it is a snapshot, rebuild it after the contracts change.

The export uses the `contract-tools.py` shipped with `reinit` (tool version 21 or later), so it works on a workspace whose own copy is older.

### Access

```
python3 -I <this skill>/build.py password                      set or change the password (asked twice, or read from stdin)
tailscale serve --bg --https=8443 http://127.0.0.1:8765        once per computer; `... --https=8443 off` closes it
```

The server always listens on `127.0.0.1`. It answers requests addressed to `127.0.0.1`/`localhost` with no proxy header; any other name is refused, so a web site cannot read the page by pointing its own name at this computer (DNS rebinding). With a password set it also answers what `tailscale serve` forwards, on any of its ports (also `--http`), under this machine's Tailscale name or address, only for the account that owns the machine (the identity `tailscale serve` adds). Other accounts, tagged devices, `tailscale funnel` (the public internet) and other proxies are refused.

When a password is set, every page, update, history, character image and command needs it, on this computer too: the page asks for it in a popup. It is required for the chat to the agents and for Tailscale access, and has at least 5 characters. Only its scrypt hash is kept, in `~/.config/contract-factory/password` (each computer has its own; never in the repository). The session is a cookie and lasts until the server restarts, at most 7 days. After 5 wrong passwords the door locks for 60 seconds, doubling at each further one up to an hour; local and Tailscale attempts are counted apart. A restart of the server reads a changed password and forgets sessions and locks. A short password relies on that lock and on Tailscale: use a long one if you can. Restart the server after changing it.

### Following an agent (experimental)

The factory follows the **Claude Code, opencode and Pi** sessions of the project and shows them through a character with a speech bubble. Claude Code is read from `~/.claude/projects/<root>/*.jsonl`; opencode from its local database `~/.local/share/opencode/opencode.db` (read only: the latest project session and those chosen in the chat, with their subagents and their recent history shown at start); Pi from its JSONL files `~/.pi/agent/sessions/--<path>--/<time>_<id>.jsonl` (`PI_CODING_AGENT_SESSION_DIR` moves them; `pi_sessions.py`: messages, thinking, tool calls and results, and the history; the conversation of a Pi agent in the chat is the one herdr names, else the latest written in its folder when no other Pi agent shares it). The character is chosen in the settings, for the whole computer (`~/.config/contract-factory/settings.json`; a linked computer's projects are drawn with yours). `lupin` (the default) is drawn by the page. Any other character is a local folder `~/.local/share/contract-factory/characters/<name>/` with its images and a `character.json`: `{"states": {"idle": "idle.gif", ...}, "icon": "icon.png"}`; the states are `sleep`, `idle`, `think`, `talk`, `read`, `edit`, `work`, `test`, `pass`, `fail` (a missing state uses `idle`). The toolkit ships no images for them. The settings list the characters found. A pack may also give `confused` and `ask`; without them `think` and `talk` are used.

| State | When |
|---|---|
| think | a message of the user or the result of a tool arrived and the agent has done nothing else yet |
| talk | the agent writes a message |
| read, edit, test, work | a tool is running (it stays, without falling asleep, until the result) |
| pass, fail | a test passed; an action failed |
| confused | 2 failed actions in a row, or the same file edited 4 times in 2 minutes with no test passing |
| ask | the agent asked a question with `AskUserQuestion` (permission requests are not recognised) |
| idle, then sleep | the turn is over; asleep after 25 seconds. A session silent for 10 minutes (30 with a question) is taken as closed |

The whole message (the open bubble, the chat and the history) is shown as Markdown for what the agent writes, thinks or asks; commands and outputs stay as plain text. The text is not trusted: raw HTML is shown as text, only web and mail links open (in a new tab), a link to a contract's `.md` file opens the contract in the page, and images become links.

The bubble names no session (only the contract, when the message is about one). The history header does: the agent chosen in the chat; else `opencode · title`, or `claude`, with a number when there is more than one session since the page opened (`claude 2`). Its tooltip gives the session id. The numbers are not herdr panes.

A page that has not received a conversation yet (just opened, the server just restarted, another agent chosen) opens the chat on its latest answer from the transcript or the database (with no agent chosen, of the session written last), while the character stays asleep.

**History** (the `☰` button of the chat; without the chat, a click on the character): the whole session, of either agent, 5 messages at a time, oldest first within the group, also those written before the server started. `‹` `›` move by a group, `«` `»` jump to the first and the latest; on the latest group new messages appear by themselves, on an older one the view stays. It lists what the bubble shows (messages, thinking with text, questions, tools, errors, passed tests), not the user's prompts. The server reads it from the transcript or the database on request (`GET /history`) (see Access for who may ask); when it cannot, the page lists what it received since it was opened, and says so.

Symbols above the character (dots, question marks, exclamation mark, drop, z) show the state for every character.

### Control bar (experimental)

With a password set and herdr installed, every project has a chat that writes to an agent already running in [herdr](https://herdr.dev). The `AI` button in the header (or Ctrl+I) opens and closes the character and its chat together; there is no separate chat button, the choice is remembered in the browser, and a page that finds `AI` on opens both. A click on the character folds the chat to its bubble and opens it again: the bubble grows to the whole message and follows what comes next, and under it are the composer and the choice of the agent; `☰` shows the session's messages (see History). Opening and closing are animated, like the character also when the system asks for reduced motion. With `AI` off nothing opens by itself: the button turns red while an agent waits for an answer. The chosen agent is the whole chat: composer, terminal, bubble, character and history are its own, and each agent keeps its draft. Chips above the composer (and a `!` or `✓` on the character) tell when another agent waits for an answer or has finished; a click moves to it, nothing moves by itself. To know an agent's conversation the server takes the processes of its pane (herdr); that conversation is then followed also when the agent works below the project folder. Claude Code: it reads `~/.claude/sessions/<pid>.json` (`claude_sessions.py`; an internal file of Claude Code, which may change). opencode keeps no such file: with one opencode agent in a folder it is the latest session written there since the process started; otherwise, or before it writes, the one named by `--session` on its command line (on Linux; both need `/proc`). So an opencode agent has no conversation until it writes, and two in the same folder have none without `--session`; after switching session inside opencode, the `--session` of the command line may be the old one when it is all there is. When the conversation cannot be told (also another kind of agent, or another Claude configuration folder) the chat says it is not available, never showing another one: use `>_`. With no agent chosen the character follows every session. The session stays the one in its terminal; nothing is restarted.

It needs a password (see Access). The local address also works in a side panel of another local page, such as the ovis web panel.

- **To whom**: the agents herdr lists in the project folder or under it. The page preselects the pane the server was started from, else the only agent; it never moves to another agent by itself.
- **Send**: `➤` or Enter writes the message and submits it (Shift+Enter: new line); slash commands work as typed.
- **Requests**: when herdr reports the agent `blocked`, the chat opens with the terminal screen (and the character shows a `!` while a request waits) and the keys (arrows, Enter, Esc, Tab, Shift+Tab, Space, Backspace, 1-5, y, n). `➤` is off meanwhile; `Inserisci` writes text without Enter, for a free answer. A key or an inserted text goes through only if the screen has not changed since the page showed it (Esc always does). The `>_` button opens the box at any time, also when herdr misses a request. It is a snapshot refreshed about once a second, not a full terminal: read a long request in full there, or answer in the terminal.
- **Safety**: whoever knows the password and can reach the server can make the agent act and approve its permissions. Sending is also refused unless the request comes from the page itself (Origin). With the chat on, the page has a Content Security Policy, so HTML in a contract cannot run scripts or load remote images.

Another terminal needs one adapter with the methods of `herdr.py` (list the sessions, read a screen, submit a message, write text, press a key), used in place of `Herdr` in `build.py`.

## What the page shows

A warm workbench style: cream cards, 2px ink outlines, hard offset shadows, a dot grid, Space Grotesk and Space Mono (fonts, `marked` and `mermaid` load from CDNs; without network the View falls back to plain text).

- **Tree and boxes.** On the left the contracts as a file tree: a *structural* contract (one that covers exactly one file or folder, and is named after it) has a folder or a document icon, a *conceptual* one (several files or folders, or none) a dashed violet diamond, listed after the structural ones; the same word is a pill on the box and on the graph's cards, and the strip above counts both. The open tickets are counted on each row. The graph is a DAG, so each contract has one home, where it unfolds (the parent whose folder holds its files, else a parent below the root contract rather than a transverse one, else the first it implements); under its other parents it is a `↗` shortcut that leads home, and `⑂N` marks it at home. Click a contract: it opens as a box in full (Purpose, View with its rendered diagrams, every clause with its verification, Notes, files, tickets) with its child contracts as closed boxes nested inside it, each opening the same way. The browser's back returns to the contract read before. On a narrow screen the tree and the box are shown one at a time.
- **Clause links.** Under every clause, chips: `coperta da` (the child clauses that cover it), `copre` (the parent clauses it covers), `enforced on`, `citata in` (the Views that cite it with 🟣), and its open tickets. A chip, or a clause link in the text, opens the boxes down to that clause (inside the box you are reading when possible), scrolls to it and highlights it. The other links in the text work too, in the boxes and in the reader: `#clauses` highlights the clause the link names, `#notes` the term's row in the Notes (else the whole Notes), `other.md` leads to that contract, a web or mail address opens in a new tab. A path to another file of the project is not opened.
- **Graph view** (the page opens on it, framed whole). The graph is drawn as a tree: each contract sits under its main parent (the one it shares most clause links with), every subtree in its own space, with elbow lines for `implements`; four or more leaf children are stacked in columns under their parent. A contract with other parents too is marked `+N padri` and joined to them by faint dashed arcs. An arrow from each clause to every clause that covers it.
  - *Opening*: every contract starts as a small card (name, one dot per clause: red for an open ticket, yellow for one that depends on it), joined by `implements` lines. Click a card to open it to its clause rows together with every card bound to it by a clause link, so the arrows between clauses appear; one card is open at a time, so opening another closes the previous group, and clicking the open card again closes it. Click a clause to light its chain and read its text in the box at the top left; nothing moves. Esc closes the reader, or every open card. The clicked card stays still on screen while the others slide. Drag, scroll with two fingers or turn the wheel to move around (Shift+wheel: sideways); pinch, or Ctrl/Cmd+wheel, to zoom on the pointer. Dragging selects no text.
  - *Broken chains*: a clause with an `open` or `rerouted` ticket turns red the covered-by edges up to the roots (solid for `code`, dashed for `contract`/`escalate`), and the clauses above it get `⚠ dipende`.
  - *Focus and reader*: the chain of the clicked clause or card lights up (blue down, tomato up, with dashes flowing along it). `leggi →` on a card, or `leggi nel contratto →` in the box of a clicked clause (the reader opens on that clause), opens a reader: a wide sheet over the darkened graph with the whole contract, drawn as in the boxes, and an index of its sections on the side. Its top row leads to the parent contracts and back to the one read before; links and child contracts open in the reader, leaving the graph as it was. `grafo ◎` closes it and frames the contract being read; `×`, Esc or a click outside close it. While it is open the character's bubble is hidden, unless the chat is open. `albero →` in the reader opens the contract in the tree view; `grafo ◎` on a box comes back. Search results and links open the card, light the clause and frame them.
  - *Motion*: when live data changes, cards slide to their new place, new edges draw themselves in, removed ones fade. The chain of the clause the agent works on (from `flow.json`) flows continuously. Every live event sends a pulse that climbs from the clause to the roots (yellow, red when a ticket opens, green when it is resolved), queued one after another.
  - *Records in the card*: a stage, a register entry or a ticket opened in the card is drawn under its title as a row of chips (state, resolution, type or direction, dates, contract, related) and its Log as a timeline (`time · event · actor`, the detail below); the tables of Goals and Contracts are drawn as tables.
- **Search and stats.** The search box finds contracts and clauses by id or text; the strip at the top counts contracts, clauses, links, open tickets and lint problems.

## Files

| File | Role |
|---|---|
| `build.py` | Runs the export and inlines data, style and scripts into `template.html`; `add-path`, `list`, `remove-path`, `start` |
| `hub.py`, `hub.html` | The one live server of the computer: login, panel of projects, each project under `/p/<project>/` |
| `registry.py` | The list of registered projects |
| `characters.py` | The characters of this computer and the one chosen |
| `peers.py`, `remote.py` | The linked computers: links and keys, calls, the command log; their projects shown here |
| `template.html`, `icon.svg` | Page skeleton; the icon of the browser tab, the head drawn on the `AI` button |
| `refs.py` | what a reference in the chat stands for: contract, `contract#clause`, file, `file:12`; every file inside the project, none excluded by name (hidden folders, keys and `.env` files included), nothing outside it (`/ref`, `/refs`); `site()` serves a project's html with its css, scripts and images, for a tab of its own (`/site/<key>/…`: the key in the address is the permit, the page runs sandboxed) |
| (`live.js`, `renderer.js`) | a relative link (`../uscite/x.md`, `./n.md#sezione`) in a contract or in a file shown by the preview leads from the file it is written in, and opens in the preview; a link counts as a contract only when it names it or is its file; the preview draws itself again within 2 s when its file changes; the folder button of the header browses the whole project |
| (`live.js`) | the preview card also opens as a page of its own, `?view=<file, folder or contract>`: the middle click or Ctrl+click on a file, folder or contract link, or the ⧉ button of the card, opens it in a new tab with the preview only (folders to browse, back, "progetto" for the root), to read two or more side by side |
| (`live.js`) | the folder button of the header opens a list of the project's files on the right (like Stage, Off contract and Tickets, one list open at a time, each with a counter where it makes sense): a folder opens inside the list, with buttons for root, up, back and forward over what was visited; a file opens in the preview docked against the list; the button closes the list |
| (`live.js`, `/stages`) | the side dock (right, tabs **Stage**, **Off contract**, **Attività**; the page and the agent make room for it): Stage lists the workspace's `stages/` in creation order with status, dates, goals and steps counts, the locks held and related stages (old handoffs under their own heading); Off contract lists the register's entries the same way; a click opens the file in the preview as any file (middle click or Ctrl+click: a tab of its own) |
| `highlight.js` | colour for the code in the preview (py, c, cpp, java, go, rs, js/ts, sh, sql, json, yaml, ini, css, html) and csv/tsv as a table; no library |
| `access.py` | Who may use the live server: local or Tailscale, password, sessions, the password page |
| `control.py`, `control.js` | Control: targets and sending rules; the chat and the terminal box |
| `herdr.py` | herdr adapter of the control bar |
| `claude_sessions.py` | The Claude Code conversation a process is running |
| `renderer.js` | Index, markdown and diagrams, boxes, contract body, file tree, reveal of a clause, search, switch between views |
| `live.js` | Live mode: event stream, diff of two exports, agent and change marks |
| `graph.js` | Graph view: layout by level, cards, clause edges, focus, pan/zoom |
| `style.css` | The workbench style (one light theme) |

The data format is the output of `contract-tools export`, described in the contract-flow README.

## References in the chat

Every contract or file an agent names (markdown link, backticks or bare, relative, absolute or in the contracts folder; Claude Code or opencode alike) opens as a preview beside the chat. Bare names become links only when the server confirms they exist, so ordinary words stay text. `←` goes back, `grafo ◎` shows the contract in the graph, Esc closes. Served only after the access checks of this skill.

The files and folders under "File che governa" (live page only) open in the same preview: a file shows its text, a folder lists its contents (click to go in, `..` to go up), a pattern like `src/*.py` lists the files it matches. Hidden folders, keys and environment files are never listed or shown.

PDF files open in the preview with the browser's own viewer (`/raw`, served only for `.pdf` and `.docx` inside the project, up to 40 MB). Word files (`.docx`) are turned into text in the page by the `mammoth` library, loaded from the CDN the first time one is opened (so they need the internet once; images are not shown). With the chat on, the page's CSP allows exactly that script and same-origin frames.
Images (`.png .jpg .jpeg .gif .webp .bmp .ico .avif .svg`) open in the preview too, inside an `<img>` (an SVG shown that way runs no script) on a checkered background.
The citations of a View (🟣 `parent#clause`, 🟡 `this#clause`) are shown without the mark and without the contract name: only the clause name, highlighted violet (a clause of the parent enforced here) or yellow (its own), the full `contract#clause` on hover, a click leading to the clause. Inside a diagram only the name is left, with no colour. Other links are not highlighted, only thinly underlined. The markdown of the contracts is unchanged.

A structural contract (`kind` and `path` in the export of contract-tools) shows what it covers as "Cartella coperta" or "File coperto" ("Repository coperto" on the root), a button that lists it in the preview.

### Linked computers

Each computer runs its own factory; two of the owner's computers can be linked over Tailscale, and then see and command each other's projects (`peers.py`, `remote.py`; design: `docs/contract-factory-multimacchina.md`). On each: a password, `start` running, and `tailscale serve --bg --https=8443 http://127.0.0.1:8765`.

1. On the first, open the settings (`⚙`): the factories found on the owner's machines are listed there (every half minute each machine that is on is asked, on port 8443 and on this one's, whether a factory answers). Type the second's password beside it, or paste its link. It gives back a long random key (the password is not stored): the first now enters the second.
2. On the second an entry appears by itself, **in attesa di password**. Typing there the first's password makes the access go both ways.

The boxes of the other computer's projects stand with the local ones, named after their machine; a machine that is off stays listed as offline. `scollega` ends both directions (a computer that is off is told when it comes back); changing a password ends the links that opened that computer. A project of a computer without herdr can only be watched, also from another computer. A computer forwards only what was asked of it to the ones it is linked to, never a link of a link. It does not run what the other sends: the page of a remote project is drawn with its own scripts and characters, from the other's data. A link works only with a machine `tailscale status` lists under the same account (no tagged devices, no other addresses). Links are in `~/.config/contract-factory/peers.json` (readable only by the user); every command that reaches an agent, with who asked, and every link made or ended, is a line of `~/.local/state/contract-factory/commands.log` on the computer that runs it.

## Writing

In the live page the preview card has `✎ modifica` on every text file it can show whole (not a truncated, binary or very large one). The source opens in a field; `salva` (Ctrl+S) writes it, `scarta` throws the changes away, `✎ chiudi` goes back to the view and **keeps the draft** (a dot on the button, and a note on the file, say there is one; it survives a refresh and a reload of the page). While the field is open the card is not redrawn under the writer: if the file changes on disk meanwhile, a note offers `tieni la mia` (the next save overwrites) or `prendi la nuova` (the draft is dropped).

What a save does, in order:
1. The server checks the request as it checks the agent commands: an address from this computer or the Tailscale account, the page's own origin, `application/json`, the session (password). Then it asks `contract-tools scope touch <file> --dry`: a **contract held by a building stage is refused** (the stage's lock); a locked code file is only a note.
2. It replaces the file only if it is still the one the writer read (the SHA-1 of what it read travels with the text); line endings and mode are kept; the write is atomic. Nothing is excluded by name inside the project, hidden folders and `.env` included; nothing outside it is reached.
3. `scope touch` adds to the scope the contract the file is (or the contracts that govern it, never the root one): they are **to check** (a pill on the contract in the page, and the project is not stable meanwhile). Tickets, register entries, stages and the workspace's docs call for no contract: the lint checks their form and its lines about the file come back in the answer.
4. Twenty seconds after the last save (each save restarts the wait), `contract-tools scope check` runs in the background, one at a time: it verifies only the contracts the scope names (the lint problems about them, and every scripted clause). A contract that passes leaves the scope; a failing clause gets a ticket (direction `escalate`: the one who reads decides whether the code or the contract gives way), and the entry stays. A ticket the check opened closes itself when its clause passes again. Clauses verified by a judge are listed, never block.

A project of another computer reached through a link is read only: the write is not forwarded.
