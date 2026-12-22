---
name: contract-flow
description: Workflow: keep a project's code and its contracts in 1:1 parity, from first setup to a stable project. Contracts are readable documentation with verified clauses. Orchestrates reinit, contractualize, restructure, recontract, parity-check and mr-wolf.
---

# Contract flow

Every part of the project is documented by a **contract**: readable documentation (plain-language text and diagrams) that enforces specific files through named **clauses**, each with a declared verification (unit, interface, integration, end-to-end, script or ai-check). Contracts follow one fixed template, checked by the lint (`contract-tools lint`), and leave no grey zone. They form a graph, from roots that document the whole system down to leaves that enforce files, where a contract can have several parents so shared requirements (security, quality) are written once. Every file of the contracted domain is either covered by a leaf or recorded in `off_contract/`. This workflow loops until every contract conforms, every clause passes and nothing is off contract:

```
change contracts (grilling) → parity check → tickets → Mr. Wolf resolves code tickets
        ▲                                                         │
        └────────────── contract / escalate / rerouted tickets ◄──┘
```

## Skills used

- `reinit`: initialises the workspace from zero, or enforces the new version of the flow on an existing one
- `contractualize`: writes one detailed contract from listed sources (code, documents, contracts)
- `restructure`: observes the quality of the graph against a purpose and changes its shape (also designs it from requirements); it writes no content and calls `recontract` for that
- `recontract`: changes what contracts say for a task, brings off-template, outdated or incomplete contracts back to standard, and writes what `restructure` asks
- `parity-check`: sweeps tickets, runs the lint and the verifications, finds files and decisions off contract and gaps, and opens a ticket for every discrepancy
- `mr-wolf`: resolves code tickets one at a time
- `mattpocock-skills:grilling` (external, used by `restructure` and `recontract`)
- `off-contract`: keeps the `off_contract/` register complete (adds and edits its entries); automatic from this flow, or called by the user
- `staging`: passes the work on through stages: closes the one a session worked on and writes the next ones, asking the user what each must reach, several at once if they do not clash
- `contract-tools.py` (in the tests folder): the script that lints, verifies, writes every ticket, the `off_contract` register and every structured part of a contract, regenerates the links, `INDEX.md` and the docs index, keeps the scope and the position of the flow, prints quotes and the position header, searches contracts, and writes the handoff. Skills call it; they do not edit those parts by hand.

The external skill comes from Matt Pocock's skills and must be installed beforehand.

## Workspace

All state lives in the workspace (contracts in one flat folder with a generated `INDEX.md`, the `off_contract/` register, supporting documentation under `docs/` with its generated index, tickets, stages, and a README with the configuration and formats) and in the configured tests folder. Every skill reads it from there. Stages (and the handoffs of older versions) are always written to `<workspace>/stages/`. Supporting documentation is evidence, not an obligation: a decision or a requirement lives in a contract or in `off_contract/`, never only in a document.

## While the flow is active

These rules hold from the moment `/contract-flow` starts until the user stops it.

### Citations

Every word of yours about the system rests on a contract's words.

- **Quotes.** What a contract says is shown only as a **quote**, printed by `contract-tools quote <contract>#<clause>` (or `quote --all <contract>`), never written from memory and never paraphrased as if it were one:

  ```
  quote — auth_session#session_expires (contracts/auth_session.md:42)
  > The token expires after 15 minutes.
  ```

  In chat, print it with `contract-tools quote --chat <contract>#<clause>`: the reference becomes a link that opens the contract rendered, and the text is the same.

  ```
  📄 quote — [auth_session#session_expires](file:///home/you/project/contracts/auth_session.md) · line 42
  > The token expires after 15 minutes.
  ```

  In tickets, stages and contracts use the plain form above, without `--chat`.

  The text must be the clause's exact text; it may be cut with `…` only if what is kept is identical. In tickets, stages and contracts the lint (`check-quotes`) rejects a quote that differs from its contract. In chat nothing checks it for you, so use the tool's output.
- **Names are words.** Contracts, clauses and tickets are named with words (`auth_session#session_expires`, `T-timeout_too_long`); never refer to them by number or code.

### Reply format

Every reply while the flow is active is printed by `contract-tools reply`, never typed by hand. It is the only rule of form: apart from it, write as you naturally would, with ordinary words, sentences and formatting.

**In contract** (the default):

```
contract-tools reply --contract <name>... --file <path>... --text "<description>" --option "<proposal>"...
```

Before a workspace exists (step 0, or a project not yet set up), `contract-tools.py` is not in the project: run the copy shipped with `reinit` instead, `python3 -I ../reinit/templates/contract-tools.py reply ...` (path relative to this skill). It needs no workspace; with none, nothing can be linked and names stay plain text. Never skip the format: if the tool cannot run at all, write the same parts by hand.

```
The code never expires a session, while the contract says it must after 30 minutes.
────────────────────────────────────────────────
1. Open a ticket to fix the code
2. Change the contract

────────────────────────────────────────────────
📄
- [auth_session](file:///home/you/project/contracts/auth_session.md)
- [security](file:///home/you/project/contracts/security.md)
```

1. A description of the output in plain, human, concise language.
2. A line.
3. Numbered proposals for what to do next.
4. At the bottom, after an empty line and a line, 📄 and the contracts (`--contract`) and the files (`--file`) involved and being worked on, one per line, each an absolute `file://` link to its file (a relative path is not clickable in a terminal), so a click opens it. With none, `📄 no contract involved`.

**Out of contract** (a decision taken outside the contracts):

```
contract-tools reply --outside <name> --contract <name>... --file <path>... --text "<description>" --option "<proposal>"...
```

The entry `<name>` must be in `off_contract/`: add it first with `outside add`. The tool prints its `Description` and `Risk`, then the description, the numbered proposals and, at the bottom, the contracts and files given. This form **describes, it does not prescribe**: the user may continue, now or in batch before re-contracting; it does not ask permission and does not force a return to the contracts. It needs a workspace: without one, there is no register to cite.

```
⚠️ OUT OF CONTRACT · price_today
Decision: Use a fixed price for today.
Risk: The billing contract does not describe it, so code and contracts diverge until re-contracted.
────────────────────────────────────────────────
The fixed price is outside the contracts; the register keeps it visible until re-contracting.
────────────────────────────────────────────────
1. Continue (re-contract later)
2. Batch it with the other out-of-contract decisions
3. Re-contract now (`recontract`)

────────────────────────────────────────────────
📄
- [billing](file:///home/you/project/contracts/billing.md)
```

**Every contract and every file you name is a link.** The tool links by itself, in the description and in the proposals, every contract name (also `contract#clause`) and every path of an existing file (also with `:line`), so write them plainly, spelled exactly as the contract id or the path from the project root. A path that does not exist stays plain text: check it before you cite it.

The same two forms apply to what the other skills of this flow tell the user.

### Statement check

This procedure runs before answering any question or request about the system while the flow is active. Do the steps in this order:

1. **Search by quote.** Run `contract-tools find <the words of the request>` and `contract-tools which-contracts <each file named or touched>`.
2. **Off contract** (`OFF CONTRACT`, exit code 3): follow **Off contract**. Do not present the request as backed by a clause; record it and let the user decide whether to continue.
3. **Compare.** Put the request against the quotes found and read the code they enforce. Write one line with exactly one of these outcomes:
   - `compatible`: the contracts allow it. If the code disagrees with a quote, open a code ticket now (`contract-tools ticket new`).
   - `contradicts`: show the quote that contradicts it and the code (path and line), then ask whether to change the contract (`recontract`) or drop the request. Do not carry the request out.
   - `undecidable`: the quotes neither allow nor forbid it; show them and ask the user, then recontract or open a ticket.
4. **Differences between contract and code.** When the user is right and the contract is outdated, propose `recontract` with the code as evidence; when the contract and the code disagree with each other, open the ticket. Never accept a statement that contradicts a quote, and never change a contract because the user said so without showing the quote and the code. If the user declines or postpones a proposal, open the ticket anyway (direction `contract` or `code`): nothing found stays only in the conversation.
5. **Show the work.** Print the reply with `contract-tools reply`: the description says the outcome (compatible, contradicts, undecidable) and shows the quotes it rests on, as printed by `contract-tools quote`.

### Off contract

When `find` or `which-contracts` ends with `OFF CONTRACT` (exit code 3), say `off contract` and name the file or the words. Record it in `off_contract/` with `outside add`: type `uncontracted` for a file no leaf enforces, `requirement` for a new requirement, `decision` for a decision the user takes outside the contracts, `idea` for something discussed and not decided (it starts as a `draft`). While an idea is explored, `outside edit` changes it and each change is logged; when decided, `outside status <name> open`.

Then:
- the user may continue, now or in batch before re-contracting; the reply uses the out-of-contract form and states the risk;
- offer `contractualize` for code that exists, and `recontract` (or `restructure` if it needs new contracts) for a new requirement, whose `clause add --ticket` writes the clause (with `--on` the contracts it is enforced on, if the contract enforces contracts), a failing stub and its ticket together.

Do not present an off-contract decision as if a clause allowed it, and do not leave it only in the conversation: the register is the trace. A document under `docs/` can explain an off-contract decision, but the entry in `off_contract/` is the record; the document is evidence. Only what **Excluded** names (`EXCLUDED`) is not governed by the flow and is handled normally; every other file must be covered by a contract.

### Rigidity

The flow is strict because it contracts other workflows, which may be as flexible inside as they like. These rules do not bend:

- **No discrepancy is forgotten.** Every difference between a contract and the code, found by any skill or by the statement check, becomes a ticket the moment it is found, without asking. The user may change its direction or close it as `obsolete` with a reason; they cannot have it not opened. The project is not stable while a ticket is `open` or `rerouted`, or while `off_contract/` has entries.
- **Tertium non datur.** Every decision, requirement, constraint or idea discussed in the project is in a contract or in `off_contract/`: there is no third place. An idea still being explored is a `draft` entry there. Not the conversation, not a ticket, a handoff, a document under `docs/`, a code comment or a memory: those can only point to where it is recorded. `off_contract/` is mandatory in every workspace and always at `<workspace>/off_contract.md` (the lint fails if it is missing: `outside init` creates it). Invoke `off-contract` for this: it checks what was said against the two places and records what is in neither (encode it with `recontract`, or it adds the entry with its risk). It runs when the user raises an idea, decision or requirement that is not going into a contract now, at the end of step 2, after a parity check that printed `OFF CONTRACT`, and before every `staging`. The user can also call it by hand (`/off-contract`).
- **Out of contract is allowed, but recorded.** A decision outside the contracts, including a change to governed code the user wants now, is allowed. Record it in `off_contract/` with `outside add` and use the out-of-contract reply: it states the risk of desynchronization, and the user may continue now or in batch. Never present it as if a clause allowed it, and never leave it only in the conversation. The parity check still opens the code ticket for the contract/code mismatch; the register holds the intent to re-contract.
- **Inside the contracts, code is never edited directly.** A request to change code that a clause governs becomes a requirement first (`recontract`), then a code ticket, then `mr-wolf` at step 5. Requests on excluded files are done normally. The only way out of the flow is the user stopping it, which writes a handoff.
- **The goals end the session.** Write each step of the stage you work on as you do it (`contract-tools stage did <name> --detail "what you did, why, what came out, which files" --problem "..." --action "..." --result "..."`: the detail is in words, never empty, and the three lines (problem, action, result) are your own one-line summary of it; `stage progress` says how far a goal is). Every turn ends with a written message to the user, not with a command: steps describe, they are not a plan to tick. Read the stage with `stage brief <name>`, not the file. If the work shows the goals or the ground were wrong, change them with `stage edit --why` (the tool warns and writes it as a step) and tell the user. When you judge the goals reached, say so to the user and, once they agree, invoke `staging` (close the stage with its status, then write the stages that follow after asking the user) and **recommend a new session for each next stage** instead of carrying on here. The stage holds locks on its contracts: work outside them stops the session, which takes them with `stage lock` (refused if another stage holds them) or tells the user.
- **An autonomous stage does not disturb the user.** When the stage you work on is autonomous (`stage brief` says `mode: AUTONOMOUS` and lists its decisions), its goals and decisions are the whole brief: ask nothing, offer no options, do not use the numbered replies between steps, run Mr. Wolf in automatic mode and tickets one after the other (step 4 is not asked: the answers are these). Stop only for an alarm: a missing or contradicted decision, a check that fails and cannot be fixed within the decisions, a refused lock; then record the question in `off_contract`, end the stage `incomplete` with the question as `--reason`, and tell the user once. `stage end --status complete` is refused while what the stage changed does not pass its verifications: fix it within the decisions or stop as above. When it ends, write one message to the user.
- **Structure goes through the tool.** Tickets, clauses, edges, scope and stages are written only with `contract-tools`; you write prose. The entries of `off_contract/` are changed with `outside` (each change is logged). The lint catches anything left inconsistent.
- **Keep your place.** Run `contract-tools summary` when the flow starts and after every step, and read its state instead of rereading all tickets. The scope is kept in `scope.txt` (`contract-tools scope add`) and the position in `flow.json` (`contract-tools flow`), not in your memory.

### Other rules

- **Off contract entries** are recorded in `off_contract/` and stay visible until dealt with. The lint reports `OFF CONTRACT` for a file no leaf enforces that is not recorded, and for a register that is missing or malformed. Entries are never deleted: they are closed (`completed` or `not_planned`) and stay as the history; only `open` entries keep the project from being stable.
- **Scope tracking.** Add every contract changed and file touched to the scope with `contract-tools scope add`. It is what is left to check, and the scope of the next parity check: **the project is not stable while it holds an entry**. A parity check that passes takes the entries it checked out (`contract-tools scope check`, or `scope remove <entry>`; `scope clear` after a full check). Files written by hand from the contract factory enter it by themselves (`scope touch`).

## Steps

### 0. Locate the workspace
- Once the workspace is found, run `contract-tools flow start contract-flow`; at every step below, `flow step <n> <title> --of 6`, and `flow set --name <skill>` whenever you invoke a skill, so the header names the skill at work. `staging` ends the flow with `flow stop`.
- Look for `Contract-flow workspace: <path>` in `CLAUDE.md`/`AGENTS.md`, then for a `README.md` containing `<!-- contract-flow-workspace -->`. Show the user what you found and ask them to confirm.
- **Tool version.** Run `python3 -I <tests folder>/contract-tools.py --version` and the same on the copy shipped in the `templates/` folder of the `reinit` skill. If the project has no `contract-tools.py` (an old `contract-lint.py`), the command fails, or the number is lower, say that the workspace is out of date and offer `reinit` in update mode before anything else. If the user declines, continue, and say that the checks may not match this workflow.
- If none exists, invoke `reinit`. Then:
  - the project has code: split the repository (less what is excluded) into parts a reader can study in one go (with the user), invoke `contractualize` on each part, then `restructure` to arrange them under parents (and add contracts for requirements not yet in the code)
  - no code yet: invoke `restructure` to build the graph from requirements (or write leaves first and add parents later)
- Then go to step 3 with the whole graph as scope.
- If a skill stops because the job belongs to another one (shape: `restructure`; content: `recontract`; documenting code: `contractualize`), invoke that one.

### 1. Resume
- Run `contract-tools summary` and `contract-tools stage list`, and, if the project has older handoffs (files named by date in `<workspace>/stages/`), read the most recent one. Tell the user where the work stands: the stages building, planned or incomplete.
- **The session works on a stage.** If the user names one (a name such as `parser-csv`, or "begin `parser-csv`"), run `contract-tools stage begin <name> --note "<a name for this conversation>"`: it takes the locks on the stage's contracts and opens a session (its line, with its start time); if a lock is held by another stage it refuses: say so and ask the user before going on. From then on run contract-tools with `CONTRACT_STAGE=<name>` (define `CT="CONTRACT_STAGE=<name> python3 -I <tool>"`): the tool refuses to write a contract that another stage holds. Read `stage brief <name>`: its goals are the goals of this session, and its contracts the only ground it works on. If stages are waiting and none is named, show `stage check` (which can start now, side by side) and ask which one this session takes, or whether to divide the work into stages first (`staging`). If there is no stage and the task is more than a small change, ask the user what it must reach and write it (`staging`, *Ask first*, then `stage new`, `stage begin`), so that the goal is explicit and a parallel session can be checked against it.
- Then ask what to do:
  - continue from there (open tickets → step 4)
  - start from a new requirement (step 2)
  - contract existing code (`contractualize`, then step 3)
  - reorganise the contracts (`restructure`, then step 3)
  - check a part of the project, or all of it (step 3)

### 2. Change contracts
- **Entry:** a new requirement or statement, tickets with direction `contract` / `escalate` or status `rerouted`, a contract that failed the lint (`contract-tools lint`), is outdated or has a gap (found by the parity check), or entries in `off_contract/` the user wants to re-contract. A contract fails the lint for the rules of its View (text and diagrams that grow downwards, citing its clauses and the parent clauses enforced on it) and of its clauses (`Enforced on`) as for any other.
- **Invoke:** `recontract`. It reads `off_contract/`: each entry it encodes is closed with `outside close <name> --resolution completed --note "<the contract>"`, a dropped one with `--resolution not_planned`. If the change is structural or a contract needs a new level, invoke `restructure`. If it is about code that has no contract, invoke `contractualize`.
- **Many contracts fail at once** (typically after `reinit` updated the tool): `recontract` them in this order, because the rules depend on each other. First the `Enforced on` of every contract that enforces contracts (`clause enforced-on`), since the Views cite the parent clauses it lists; then each View, which must be text and downward `mermaid` diagrams only (a table, tree or snippet becomes a clause), must cite every own clause (🟡 before it) and every parent clause enforced on it (🟣 before it), and say what the contract does for each. Re-run the lint after each contract.
- **Supporting documents.** A document under `docs/` whose `supports` includes a contract you changed is updated, or marked `status: superseded`; never put a decision only in a document. Links to the document from the contract, and from the document to the contract, must resolve (the lint checks them).
- **Then invoke `off-contract`**: what was discussed while changing the contracts and was left out of them goes into the register, and the entries this change encoded are closed. (It also runs whenever the user raises an idea or decision that is not going into a contract now, in any step.)
- **Output:** changed contracts and verifications, added to the scope; entries closed in `off_contract/`; the supporting documents updated.

### 3. Parity check
- **Invoke:** `parity-check` with the tracked scope (or what the user named).
- It first sweeps the tickets and runs the lint: a contract that fails goes to `recontract` (step 2) before anything else is checked on it. Then it opens a ticket for every discrepancy, without asking, records every file no leaf enforces in `off_contract/` (`outside add --kind uncontracted`), and lists contract gaps. Offer `contractualize` for each off-contract file and `recontract` for each gap or off-template contract (a gap gets its clause, a failing stub and its ticket together).
- If the check printed `OFF CONTRACT`, or the user discussed things that are in no contract, invoke `off-contract` before declaring anything stable.
- If a full check finds nothing, `contract-tools summary` shows no open or rerouted ticket and no `off_contract/` entry is `open`, the project is **stable**: invoke `staging`, tell the user and stop. If a scoped check finds nothing, say so and offer a full check.

### 4. 🛑 Tickets are open
- On an **autonomous stage** do not ask: resolve the tickets of the stage's contracts in automatic mode, sequentially, and go on to step 5.
- Otherwise show `contract-tools summary`. Ask the user:
  - resolve them, or stop here
  - for code tickets: Mr. Wolf interactive (you choose each solution), automatic (his recommendation, stopping only on alarm) or autonomous alarm (never stops)
  - sequential (default) or parallel
- If they stop, invoke `staging` (close the stage; it ends `incomplete` if work is left) and end.

### 5. Resolve code tickets
- **Invoke:** `mr-wolf` on each `open` ticket with direction `code`, passing the ticket as its document, and tell it:
  - **mode**: the one chosen at step 4
  - **clauses**: the ticket's contract and every contract it `implements`, through every parent, up to the roots
  - **check**: after executing, run the ticket clause's verification (`contract-tools verify --contract <id>`), then `parity-check` scoped to the files changed; any new discrepancy becomes a ticket, as always
  - **outcome**: `contract-tools ticket status <id> resolved --reason "..."`; if it ends `blocked`, `ticket status <id> rerouted --reason "..."` and `ticket direction <id> contract --reason "..."` instead. Add the files touched with `contract-tools scope add`.
- **Parallel**, only if the user asked: group tickets so that no two groups share an enforced file or a touched file, and run one `mr-wolf` agent per group. Tickets in the same group run in sequence.
- **Output:** tickets `resolved` or `rerouted`; files touched added to the scope.

### 6. Loop
- Run `contract-tools summary`. If any tickets have direction `contract` / `escalate` or status `rerouted`, go to step 2 with them.
- Otherwise go to step 3 with the tracked scope (`contract-tools scope list`).

Invoke `staging` whenever the user stops the flow (it closes the stage with `contract-tools stage end`, writing in `<workspace>/stages/`), so `/contract-flow` can resume it in a new session.
