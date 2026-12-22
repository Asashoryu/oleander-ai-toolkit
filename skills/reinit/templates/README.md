<!-- contract-flow-workspace -->
# Contract-flow workspace

This folder holds the **contracts** that document this project, the **tickets** that track where the project does not match them yet, and the **stages** that let a new session pick up where the last one stopped, or start from a clear brief. The checks that verify the contracts live in the tests folder named in the configuration.

## How the flow works

```mermaid
flowchart LR
    A[Contracts] -->|lint + parity check| B{Problems?}
    B -->|no| S[Stable project]
    B -->|contract is wrong, outdated, incomplete or off-template| R[Recontract]
    B -->|code breaks a clause| T[Tickets]
    T --> W[Mr. Wolf fixes the code]
    W --> A
    R --> A
```

| Problem | Solved by |
|---|---|
| The contract does not reflect the latest requests | `recontract` |
| The contract does not follow the template | `recontract` |
| Something the parts do or expose has no clause (a gap) | `recontract` |
| The graph is confusing or no longer serves its purpose | `restructure`, which calls `recontract` for the writing |
| The code breaks a clause | `parity-check`, then a code ticket, solved by Mr. Wolf |

1. A **contract** documents one part of the project: what it is for, how it works (told in plain language and shown with diagrams), and the **clauses** that bind the parts it enforces. It is written to be read by a person, not only checked by a tool.
2. A contract leaves **no grey zone**: everything the parts do, expose, accept, return or must never do is covered by a clause, or declared out of the contract with the reason.
3. Contracts form a **graph**: a root documents the whole system, the contracts it enforces document its parts, down to leaves that enforce files. A contract can implement more than one parent, so a shared requirement (security, code quality) is written once. No file of the repository is left uncovered, unless **Excluded** names it.
4. Every clause has a **verification**: how it is proven, with a type chosen from a closed list. A clause that cannot be verified is not accepted.
5. **`contract-tools`** is the one script that does the mechanical work: it lints the contracts and tickets, runs the verifications, and writes everything structured (see **contract-tools**). A contract that fails the lint is sent to `recontract` before anything else is checked.
6. A **parity check** runs the verifications and lists every discrepancy. **Every discrepancy becomes a ticket the moment it is found**; nothing is left in a message.
7. The project is **stable** when every contract passes the lint, every clause passes, no `off_contract/` entry is `open` and no ticket is open or rerouted.

To start or resume, run `/contract-flow`.

## Configuration

<!-- Filled in by reinit. Edit by hand or rerun reinit. -->

| Setting | Value |
|---|---|
| Workspace | {{this folder}} |
| Tests folder | {{where verification scripts and check files live}} |
| Script runner | {{how scripts are run, one command in backticks, e.g. `bash`, `pwsh`, `python3`, `npm test --`}} |
| Excluded | {{paths no contract has to cover, each in backticks, folders ending in `/`, or "none"; everything else in the repository must be covered}} |
| Extra verification types | {{types added to the closed list below, or "none"}} |
| Hooks | {{where verifications also run, e.g. CI, pre-commit, or "none"}} |
| Existing documentation | {{supporting docs that stay outside `<workspace>/docs`, with the reason, or "none"}} |

## Folders

| Folder | Contents |
|---|---|
| `contracts/` | All contracts, in one folder with no subfolders, plus the generated `INDEX.md`. |
| `tickets/` | One file per ticket, `T-<name>.md`. Closed tickets stay here with their status. |
| `stages/` | The stages of the work (see **Stages**): summary, goals, steps, locks, sessions; `stages/.locks/` holds the lock files (do not commit it). The handoffs of the first versions are here too, as they were (named by date, outside the stage format). |
| `off_contract/` (in the workspace, mandatory) | The register of ideas, decisions, requirements and files that sit outside the contracts: one file `O-<name>.md` per entry, with a status and a log, and a generated `INDEX.md`. Closed entries stay as the history. |
| `docs/` | Supporting documentation, less strict than the contracts. `docs/README.md` is the source of truth and the generated index; subfolders are optional. |
| `flow.json` (in the workspace) | The position of the flow shown in the header: flow, step, contract, ticket. Written only by `contract-tools flow`; deleted when the flow stops. |
| `scope.txt` (in the workspace) | What is left to check: the contracts changed and the files touched since the last parity check, one per line. Written only by `contract-tools scope`; a parity check that passes takes its entries out (`scope check`, or `scope remove`). **The project is not stable while it holds an entry.** |
| tests folder | `contract-tools.py`, plus one verification per clause: `<contract id>/<clause name>.<ext>` (not for `covered-by` clauses). |

## Names

Clauses, tickets and off-contract entries are named, never numbered.

| Rule | Example |
|---|---|
| At most **3 words**, joined by `_`, only `a-z`, `0-9` and `_` | `session_expires`, `T-timeout_too_long` |
| *Exception:* a **structural contract** (see **Contract graph**) takes the name of the file or folder it covers, however long | `giudice`, `valutazione_convertitori`, `my_project` for `./` |
| Written in the language of the project | |
| Describes what it means, so a reader of another contract understands a reference without opening it | |
| A **contract ID** is its file name without `.md`, with the same rules: `auth_session`. It is unique in the project. | `contracts/auth_session.md` |
| The file name is the contract's `name`, in lower case, without accents, with `_` for spaces and punctuation, so the name a reader sees and the ID a reference uses are the same words | `name: Auth session` → `auth_session.md` |
| A clause name is unique inside its contract; a ticket name and an off-contract name are unique in the project | |
| If a name is taken, reword it, never add a number | |
| A name never changes once written, unless every reference is updated | |

A clause is referred to as `<contract id>#<clause name>`, e.g. `auth_session#session_expires`. A ticket is referred to by its ID, e.g. `T-timeout_too_long`.

## Contract graph

All contracts sit in `contracts/`, one file each, with no subfolders. How they relate is written in the header, never in folders.

```mermaid
flowchart TD
    my_project[my_project · root] --> auth
    my_project --> billing
    sicurezza[sicurezza · root] --> auth_session
    auth --> auth_session
    auth_session -.enforces.-> F[src/auth/session.py]
```

| Kind | `implements` (parents) | `enforces` |
|---|---|---|
| **Root** (`root: yes`) | none | contracts or files |
| **Intermediate** | one or more contracts | contracts, and also files when they belong to it |
| **Leaf** | one or more contracts | files and folders of the project only |

- **Both fields on both sides.** If `a` implements `b`, then `b` enforces `a`. The lint rejects an edge written on one side only. A contract always enforces something.
- **Files and contracts.** A contract may enforce files, folders, contracts, or any mix of them. A leaf enforces only files and folders. Paths contain `/` or `.` (folders end with `/`; write a root file without a dot as `./Makefile`); anything else is a contract ID.
- **Structural and conceptual contracts.** A contract that covers **exactly one file or one folder** (counting `./`) is *structural*; any other (several files or folders, or none) is *conceptual*. Nothing else tells them apart: a structural contract is as much about meaning as a conceptual one, it is only limited in what it covers. The tool computes the kind (`kind` and `path` in the export); nothing is written in the header.
  - **A structural contract is named after what it covers**: the folder's name, or a file's name without its extension (`giudice` for `giudice.py`, `valutazione_convertitori` for `valutazione_convertitori/`), the extension kept (`a_md`) or the folders above it added (`triage_schema`) when two would share a name. The name may be longer than 3 words. The lint rejects any other name.
  - **The root contract is structural and covers `./`; it is named after the repository folder** (`ludovica_evaluation_dataset_test`). `./` names it and is not a cover of every file: the files are covered by the contracts below it.
  - **A structural contract below a structural one covers something inside it.** A folder contract says what must be inside (its clauses are covered by the clauses of the contracts of the files and folders in it): a ticket stays open until they respect it. It may also be the only cover of the small files in it.
  - A conceptual contract follows a subject (an environment, security, a way of measuring) and gathers what it needs from anywhere. Structural contracts need not exist for everything: `restructure` decides how far the structure follows files and folders.
- **Organisation is free.** One shape is required, always, even before the first file: the repository has its root contract, structural, covering `./`, and named after the repository folder. Everything else is a choice made with the user and changed with `restructure`: contracts may follow the folders, the subjects, or both. `contract-tools folders` shows, for the root and each first-level folder, which contracts cover it, how many files are named one by one, how many only as part of a whole folder and how many are left out: it informs the choice, and a large block is where a contract may be too generic to tell whether it covers everything.
- **No cycles.** Several parents are allowed. A requirement shared by many contracts (security, quality) is a contract that all of them implement.
- **Level of abstraction** is not written anywhere: the lint computes it as the distance from the roots (the longest chain upwards) and shows it in `INDEX.md`.
- **Navigation.** The lint writes, under the title of every contract, a block with its level, then one line each for the contracts it implements, the contracts or files it enforces and what verifies it, all as links, and it writes `contracts/INDEX.md` with the map, the levels and a table file → leaf contract. Never edit these by hand.
- **Coverage: no file is left uncovered.** Every file of the repository is covered by at least one contract, which enforces the file or a folder containing it. Only what **Excluded** names (and the workspace, `.git`, `node_modules`, caches and, with git, ignored files) is left out. A file waiting for its contract is recorded as `uncontracted` in `off_contract/`: visible while it is `open`, and the project not stable until a contract covers it. A file that is neither is reported as `OFF CONTRACT` and the lint fails.
- **Large contracts.** Size alone never makes a contract wrong. The question is: **does it have parts that are understood and changed independently?** If it does, it is split: it keeps the overview and new contracts take the detail, whatever its size. If its pieces are homogeneous (the same rules, the same reason to change), it stays whole, however many they are: never invent a contract only to make another one shorter. Past ~300 lines or ~15 enforced entries the lint prints a `NOTE` that asks the question; the contract stays conforming and is checked as usual. When the answer is "keep it", `contract keep-whole <id> --reason "..."` writes `kept_whole: <reason>` in the header and the note stops. The split, or the decision to keep it whole, is always proposed and confirmed, never automatic.
- **Built in either direction.** Top-down, a parent is written first and names the contracts it will enforce. Bottom-up, leaves are written from existing code or documents, and parents are added above them later; until then the lint reports them as orphans.

## Off contract

`off_contract/` is the register of everything that sits outside the contracts: an idea still being explored, a decision taken outside them, a requirement not yet contracted, a file no contract enforces. **It is mandatory in every workspace and always at `<workspace>/off_contract/`** (the lint fails if it is missing; `contract-tools outside init` creates it). With the contracts it makes *tertium non datur*: every decision, requirement, constraint or idea discussed in the project is in a contract or in this register, never anywhere else (not the conversation, a ticket, a stage, a document or a comment: those only point to where it is recorded). It is a record, not an obligation: a decision taken outside the contracts is allowed, but it is written down with its risk of desynchronization. A **ticket** is different: it is an obligation, a mismatch between a clause and the code that must be closed.

One file per entry, `off_contract/O-<name>.md` (names follow **Names**), and a generated `INDEX.md` that groups them by status:

```markdown
---
name: price_today
type: decision          # idea | decision | requirement | uncontracted
status: open            # draft | open | closed (a closed one also has `resolution:`)
created: 2026-11-20T10:20
---

# price today

## Description
Use a fixed price for today.

## Risk
The [billing](../contracts/billing.md) contract does not describe it, so code and contracts diverge until re-contracted.

## Scope
- [src/billing.py](../../src/billing.py)

## Todo
ask whether the price stays fixed, then add a clause

## Log
- 2026-11-20T10:20 · contract-tools · created · decision, open
- 2026-11-21T09:00 · contract-tools · done · billing contract read, the price is not mentioned
```

- **Status.** `draft`: an idea being explored, free to change; it does not stop the project from being stable. `open`: outside the contracts, with its risk; the project is not stable while one is open. `closed`: with a `resolution` (`completed`: it is now in a contract, or accepted as excluded, and the note says where; `not_planned`: dropped, and the note says why). Closed entries are never deleted: they are the history.
- **Types.** `idea` (a thing discussed and not decided), `decision` (taken outside the contracts), `requirement` (a new one, not yet contracted), `uncontracted` (a file or folder no contract enforces; `scope` is required).
- **One grammar, like the tickets.** Sections: `Description`, then `Risk`, `Scope`, `Todo`, `Outcome` only when they have something to say, then `Log`. Contracts, clauses and files are written as relative links (the tool adds them; the lint reads them back as plain names). `Scope` is a list (the files or folders; required for `uncontracted`). `Todo` is what is left (`--todo "..."`, empty to clear; emptied at the closing). `Outcome` appears when the entry is closed (`Closed completed: <where it went>`). What was done is a `done` line of the Log (`outside edit --done "..."`), the same `time · actor · event · detail` form as the tickets, and one kind of date everywhere (`YYYY-MM-DDTHH:MM`). `outside upgrade` rewrites the entries of the older forms. The stages point here: they do not copy it.
- **Edit it.** With `contract-tools outside add|edit|status|close|reopen|list`: every change adds a line to the Log. A `Description` is always required, a `Risk` from the moment the entry is `open`.
- **Re-contracting.** `recontract` reads the register. Each `open` entry is either encoded in a contract or accepted as excluded (added to **Excluded**), then closed `completed` with the note naming where; a dropped idea is closed `not_planned`.
- **No forgotten drift.** Every entry stays visible until it is dealt with. A file that no contract enforces must be recorded as `uncontracted`; the lint fails until it is, and `which-contracts`/`find` exit 3 with `OFF CONTRACT`.

## Stages

The work is divided into **stages**: a stage is a piece of the work with a summary, its goals and how far each is, the contracts it holds locked, and the log of its sessions and steps (conversations with an agent, or subagents) that worked on it. It replaces the handoff of the first versions: the stage is what a session passes on to the next. One file each, in `stages/`, named `<name>.md`. Keep stages lean: a stage small enough to hand to a subagent. An agent does not need to read the file: `stage brief <name>` prints the short card, and the commands below write to it.

- **Name, order, relations.** The `name` is the identity (lowercase words with `-`, `parser-csv`); there are no numbers. The order is the `created` time. `related` lists the stages this one is related to, with no hierarchy (it solves a part of another, is a part of a bigger one, goes with it). It is optional, and nothing waits on it.
- **The file** has the grammar of the tickets. Front matter: `name`, `status`, `created`, `started`, `ended`, `related`, `mode` (only `autonomous`, see below), `reason`. Then **Summary** (one line, for the lists), **Description** (the detail, not a repeat of the Summary: the stage told as a handoff, with the context, what must be done and why, what is known and what is not; written when the stage is created), **Goals** (a table `# | Goal | State`: the goal is fixed, its state (how far it is) is rewritten as the work goes, `stage progress`), **Locks** (a table of the contracts it works on, as links, with the state of each lock: `not yet taken`, `held since <time>`, `released`) and **Log**, the one history, `- time · actor · event · detail`, whose events are `created`, `session_began`, `step` (written **as it is done**: the line is the action in a line, and under it, indented, the three summaries Problem, Action, Result, then the whole description: what, why, what came out, which files), `progress`, `locked`, `unlocked`, `edited`, `session_ended` and `ended`. Sessions and steps are read from the log; the snapshots (git commits) are kept beside it in `stages/.snapshots/<name>.json`, out of sight.
- **Status.** `planned` (not begun), `building` (a session is working on it), `complete`, `incomplete` (work is left: the next session `begin`s it again, or what is left goes to a new stage) or `abandoned` (with `reason:`). Nobody ticks anything: the one who closes it says which it is (`stage end --status`), comparing the goals with the steps, and the user confirms.
- **Always dated.** `started` is the start of the first session, `ended` the moment it was closed; every line of the log has its time.
- **Locks, to work in parallel.** A stage works on **contracts** (`--contract`, or `--file`: the contracts that govern the file or folder, never the root contract, which governs everything). At `stage begin` it takes a lock on each: if another stage that is building holds one, `begin` is refused and says by whom. Every file and folder a contract covers is locked with it, so the lock is only on contracts; take only the contracts the work needs, not one that covers much more than that. A lock is released when the stage ends (in any status). More contracts are added with `stage lock <name> <contract or file>`; a lock left by a session that died is removed with `stage unlock <name>`. Tickets and register entries are not locked.
- **What the tool refuses.** The commands that write a contract (`clause`, `edge`, `files`, `root`, `contract`, `ticket new`) refuse when a stage other than the caller's holds its lock. The caller names its stage in the environment variable `CONTRACT_STAGE` (`stage begin` prints the line to use). Code files are not guarded by the tool: keeping to the contracts of the stage is the session's rule.
- **Changes** are not stored: `stage changes <name>` computes them from the snapshots, grouped by what they are. Those inside the stage's contracts (their files, what they govern) are listed first; the rest are listed apart as not attributed (maybe another stage's).
- **Changed while it is worked, with a warning.** `stage edit` on a stage that began prints a WARNING (the work already running was asked something else) and writes the change in the log. A closed stage can be altered too.
- **How it uses git.** Only local git, never the network. At each session's start and end the tool takes a **snapshot** of the working tree (new files included; ignored ones not, except this workspace, which is always included even if `.gitignore` lists it): a commit kept under `refs/stages/<name>/` (not a branch, not pushed by `git push`, listed by `git for-each-ref refs/stages`). The tool never commits, pushes or fetches. The lock files are in `stages/.locks/`: do not commit them.
- **Who writes it, and how.** The session asks the user first, one question at a time with its own proposal, until each stage's goals and the decisions the work depends on are clear (`staging`). Nothing is written from guesses.
- **Parallel sessions.** `stage check` lists the locks held, the stages that name the same contract (the one begun second is refused while the first builds) and those that are independent and can go side by side.
- **Goals reached, session over.** When the goals are reached, close the stage (`stage end --status complete`): the next work is a new stage, ideally in a new session (or a subagent).
- **A stage ends with the project still stable.** `stage end --status complete` checks what the stage changed, in proportion. Nothing governed changed (an executive or daily stage): nothing is checked and it closes at once. Otherwise: the lint problems about what changed, every verification of the contracts that govern the changed files, and the open tickets on them (clauses verified by a judge are listed, not blocking). If anything fails the command is refused and the stage stays `building`; `incomplete` and `abandoned` are always allowed. With another stage building, only the files in this stage's own contracts are its business. `stage begin` also warns when the project is not stable at the start (lint, open tickets, open register entries; no verification is run) and writes it in the log. A stage takes locks only when it writes contracts: an executive or daily stage has none.
- **Autonomous stages.** A stage whose goals and decisions are settled can be carried out in one pass without asking the user: `stage new --autonomous --decision "..."` (the decisions are written as `decided` lines of the log, at least one; `stage edit --decision`, `--autonomous`, `--interactive` change them later). `stage brief` then prints the decisions and the rules: no questions and no options, Mr. Wolf in automatic mode, stop only for an alarm (a missing or contradicted decision, a check that fails and cannot be fixed within the decisions, a refused lock). On an alarm the stage ends `incomplete` with the question as `reason` and the user is told once; otherwise the user gets one message at the end.

## Supporting documentation

Everything that supports the contracts but is not a contract lives in `docs/`, inside this workspace. `docs/README.md` is the source of truth: it explains how the folder is organised and lists every document in a generated index. The structure is deliberately looser than the contracts: a document can be a draft, a long analysis or a collection of references.

A flat `docs/` is fine. Add a subfolder only when a group of documents grows; suggested names, never required: `reports/`, `research/`, `use-cases/`, `references/`, `assets/`. The `kind` in the front matter says what a document is; the folder is only navigation, and the lint indexes every `.md` under `docs/`, at any depth.

A document starts with this front matter. `contract-tools doc new <name> --kind <kind> --title "<title>" --supports a,b` creates it directly in `docs/`; add `--folder reports` (or any subfolder) to nest it. `contract-tools lint` regenerates the index in `docs/README.md`.

```yaml
---
title: Pricing audit
kind: report          # report | research | use-case | reference
supports: [billing]   # contract ids; empty only for a draft or a reference
date: 2026-11-20
status: draft         # draft | final | superseded
---
```

- **Evidence, not obligations.** A document explains, investigates or illustrates; a decision or a requirement lives in a contract, or in `off_contract/` when it is outside. A document never replaces a clause.
- **A final document supports at least one contract**, or is a `reference`. A `draft` may be unattached (a use case for a requirement not yet contracted); the requirement is still recorded in `off_contract/`.
- **Superseded documents stay**, with `status: superseded`; they are history, not clutter.
- **Links.** A contract can link a document; a document can link contracts and assets. The lint checks that every link resolves and that every `supports` contract exists.
- **Quotes.** A `quote —` block in a document is checked like one in a contract.
- **Nothing outside.** Supporting documentation that is not in `docs/` is an exception recorded in **Existing documentation** with the reason.

## Contract format

A contract has **five sections in a fixed order** and a **fixed header** (`name`, `implements`, `enforces`, and `root: yes` on a root). These are the only rigid parts. Inside the sections, write freely, at the abstraction level of the contract, as long as it is shown more than told.

### Writing rules

- **Simple language.** Short sentences, everyday words. One idea per paragraph.
- **The View cites the clauses, each with its marker.** It names, as `` `contract#clause` `` (the form the lint checks), (1) every clause of a contract it `implements` that is enforced on it (the parent's `Enforced on` lists this contract), saying what this contract does to enforce it, marked 🟣 before the citation, and (2) every clause of its own, which the Clauses section then states exactly, marked 🟡. A clause never cited, or cited with the wrong marker, fails the lint. Example: *🟣 `security#no_password_logs` asks that no password reaches a log; this module passes every call through one function, as 🟡 `auth_session#log_filter` states.*
- **Which clauses may be cited.** In its text (Purpose, View, Clauses, Notes) a contract cites only its own clauses and those of the contracts above it (the ones it `implements`, directly or through others). A reference to any other contract's clause (a child, a sibling, an unrelated contract) fails the lint and is removed: a dependency goes through the graph, so if the clause is needed, the contracts are linked with `edge add` first. The only exception is the `covered-by` row of **Verification**, which cites the clauses of contracts below. A level can so be inserted between two contracts without rewriting them.
- **Every use of a clause or a defined term is a link.** A clause cited as `` `contract#clause` `` links to the **Clauses** section of the contract that defines it, and every use of a term defined in **Notes** links to the **Notes** section. The links point at section headings, which every viewer follows (an anchor inside a table is dropped by some). You write clauses and terms plainly: the lint adds the links in the prose, the View, the Clauses text and the Notes meanings. Do not write these links by hand. A `quote` prints the clause text without the links.
- **The View is text and diagrams only.** It tells how the part works in natural language, longer and more detailed than the Purpose, and shows it with `mermaid` diagrams (flows, sequences, states, dependencies, structure). **A diagram grows downwards, not sideways**: `flowchart TD` (or `TB`), never `LR` or `RL`, not even in a `subgraph`; at most 4 nodes side by side in a flowchart and 5 participants in a sequence diagram. A wider one is chained into steps or split into several diagrams, each introduced by a sentence that says what it shows. Anything that is neither explanatory text nor a diagram (a table of fields, parameters, options or states, a folder tree, an interface snippet) is not View content: it becomes a clause, or, if it only defines a term, a row of **Notes**.
- **No grey zones.** Before writing the clauses, list every responsibility, entry point, input, output, error case, configuration and dependency of the parts at this level. Each one gets a clause, or is declared out of the contract with the reason. Detail too fine for this level goes into a child contract.
- **Few entries, each useful.** A table row or a note that nobody could act on or verify is removed.
- **No undefined terms.** A term whose meaning the text does not explain goes into **Notes**.

### Template

~~~markdown
---
name: Session handling            # at most 3 words (a structural contract: the name of its file or folder)
implements: [auth, sicurezza]     # parent contracts; empty only on a root
enforces:                         # child contracts, files and folders; a leaf has only files and folders
  - src/auth/session.py
  - src/auth/store/
---

# Session handling

## Purpose
<the short, non-technical summary: what this part is for and why it exists, in 2-4 lines>

## View
<a description in natural language of how the part works, more detailed than the
Purpose, that cites the parent clauses it enforces (🟣 `parent#clause`) and its own (🟡 `this#clause`), and at least one `mermaid` diagram that shows it. Nothing else: no tables,
trees or snippets (those become clauses). Extra sections (decisions, examples...)
may follow here as ### headings, with the same rule.>

The session lives in a store. On every request the API loads the session by the cookie
the client sends, answers 200 if it is there and still valid, and 401 if it is missing
or has expired. A session that nobody uses for 30 minutes expires.

```mermaid
sequenceDiagram
    Client->>API: request with session cookie
    API->>Store: load session
    Store-->>API: session or none
    API-->>Client: 200, or 401 if missing/expired
```

## Clauses

| Name | Clause |
|---|---|
| `no_session_401` | A request without a valid session gets 401. |
| `session_expires` | A session expires after 30 minutes of inactivity. |
| `no_password_logs` | Passwords never appear in logs. |

## Verification

| Name | Type | Proves | File |
|---|---|---|---|
| `no_session_401` | interface | the API answers 401 with no cookie, an invalid one, an expired one | `auth_session/no_session_401.py` |
| `session_expires` | unit | a session idle for 30 min is rejected | `auth_session/session_expires.py` |
| `no_password_logs` | ai-check | no log call can print a password-like value | `auth_session/no_password_logs.md` |

## Notes
| Term | Meaning |
|---|---|
| session store | <what it is> |
| `refresh()` | <what it does> |
~~~

Only **Notes** is optional; write it when the text leaves a term unexplained.

### Clauses

- A clause states **one** checkable fact about the enforced files, precise enough that nobody can claim the contract allows what it does not say. High in the tree clauses are coarse ("client and server talk only over HTTP"); at the leaves they are exact.
- Names follow the rules in **Names**. A removed clause leaves nothing behind.
- **Enforced on.** A contract that enforces **contracts** (one that also enforces files may leave the column out while no clause binds a contract) has a third column in its Clauses table, `Enforced on`: for every clause, the contracts below it (directly or through other contracts) that the clause binds, comma separated. It is never empty and never names a contract the clause's contract does not enforce, and every contract cited by the clause's `covered-by` is in it. A leaf has no such column: its clauses are enforced on its own files. Write it with `clause add --on` or `clause enforced-on`; `quote` prints it under the clause text.

  ```markdown
  | Name | Clause | Enforced on |
  |---|---|---|
  | `no_password_logs` | Passwords never appear in logs. | auth_session, auth_login |
  ```
- A contract that `implements` another must not contradict its clauses. Every clause of a contract that enforces contracts is covered by clauses of those contracts (see `covered-by`).

### Verification

Every clause has **exactly one** row in **Verification**, with a type from this closed list (plus any extra type added in the configuration):

| Type | Proves | File | Passes when |
|---|---|---|---|
| `unit` | one function or class in isolation | script in the tests folder | exit code 0 |
| `interface` | what a part exposes (API, CLI, file format) as a caller sees it | script | exit code 0 |
| `integration` | several parts working together | script | exit code 0 |
| `end-to-end` | a whole user-visible flow | script | exit code 0 |
| `script` | any other deterministic check: file structure, grep, static rule | script | exit code 0 |
| `ai-check` | what no script can decide (readability, intent, absence of something across many files) | check file (`.md`) | the model finds every criterion met, citing path and line |
| `covered-by` | a clause of a contract that enforces **contracts**: the written clauses of those contracts satisfy it | the clauses that cover it, as `<contract id>#<clause>`, comma separated | the lint finds each clause in a contract below, and the model judges they are enough, citing their text |

Use `ai-check` only when no deterministic type can decide the clause. `covered-by` is the normal type for a root or intermediate contract and is not allowed on a leaf; a root or intermediate clause may use `ai-check` only with a stated reason. A clause shared by many contracts (such as security) is covered by clauses in each contract that implements it.

An `ai-check` file has this shape:

```markdown
# auth_session#no_password_logs

## Look at
- src/auth/**, every call to the logger

## Criteria
1. No log call receives a password, a hash or a form field named like one.
2. Error messages for failed logins do not echo the input.

## Fails when
Any log call could print a password-like value. Cite the line.
```

A script exits 0 when the clause holds and prints why when it does not. The **Hooks** setting says where else the verifications run (CI, pre-commit...); the parity check always runs them.

A clause with no verification row, or whose file is missing, is a discrepancy.

### Lint

`contract-tools lint` checks everything that a script can decide, and nothing else:

| Check | Fails when |
|---|---|
| Header | `name` missing or over 3 words, or not matching the file name (see **Names**); `implements` or `enforces` missing; `implements` empty without `root: yes`, or `root: yes` with parents; `enforces` empty, or naming a path or contract that does not exist |
| Root | the repository has no root contract named after its folder, or that contract is not a root or does not cover `./` |
| Structure | a structural contract not named after the file or folder it covers; a structural contract covering something outside the structural contract above it |
| Graph | an edge written on one side only; a cycle; a contract in a subfolder; a file name that breaks the rules in **Names** |
| Sections | the five sections are not present in this order (Notes may be absent), or one still holds `_to be written_` |
| View | it holds anything but explanatory text and `mermaid` diagrams (a table, a tree, a snippet); it has no `mermaid` diagram; a diagram is horizontal (`LR`/`RL`) or has more than 4 nodes side by side (more than 5 participants in a sequence); its text is not longer than the Purpose's |
| Names | a clause or ticket name breaks the rules in **Names**, or is not unique |
| Links | a link to a heading that does not exist (for instance to Notes after the last term was removed); the lint itself adds the missing links |
| Citations | a contract cites in its text a clause of a contract that is neither itself nor one above it (the `covered-by` rows are exempt) |
| View citations | the View does not cite, in backticks and outside a diagram, one of its own clauses (marked 🟡) or a clause of a parent that is enforced on it (marked 🟣), or marks one with the other colour |
| Enforced on | a contract that enforces contracts has no `Enforced on` column or a clause with no contract in it; it names a contract that does not exist or that is not below it; a `covered-by` contract is missing from it; a leaf lists any |
| Verification | a clause has no row or more than one, a row has no clause, the type is not in the list, the file does not exist, `covered-by` is used on a leaf or names a clause that is not in a contract below |
| Stale files | a file in `<tests folder>/<contract id>/` that no Verification row cites |
| References | a markdown link to a file or heading that does not exist; a path in backticks that does not exist; a `<contract id>#<clause>` that does not exist; a `file:line` whose line is past the end of the file. Code blocks are not checked. |
| Size (`NOTE`, never a failure) | a contract over 300 lines or over 15 enforced entries with no `kept_whole`: ask whether it has independent parts (see **Large contracts**) |
| Register | `off_contract/` is missing from the workspace root (it is mandatory in every workspace; `outside init` creates it) |
| Coverage | a file of the repository (not **Excluded**) that no contract covers, by name or through a folder, and that is not recorded as `uncontracted` in `off_contract/`, printed as `OFF CONTRACT` |
| Off contract | an entry file of `off_contract/` with a bad name, `type`, `status`, `resolution` or `created`, wrong sections, no Description or (when open) no Risk; an uncontracted entry with no scope or a missing path; a file enforced by no contract not recorded as `uncontracted`; the old single file `off_contract.md` or a `T-off_contract` ticket left (`outside migrate` converts them) |
| Docs | a document under `docs/` has no or invalid front matter; a `supports` contract does not exist; a `final` document supports nothing and is not a `reference`; a link or a quote does not resolve. The lint regenerates `docs/README.md`. |
| Quotes | a `quote` block (see **Quotes and position**) whose clause does not exist, whose path does not exist, or whose text is not the clause's text |
| Tickets | see **Ticket format** |

Run it from the project root: `<script runner> <tests folder>/contract-tools.py lint`. It also regenerates the links block of every contract and `INDEX.md`, so every file a contract enforces and every verification file is a link, and `INDEX.md` links each file to its leaf contracts; and it regenerates the index in `docs/README.md`. It does not judge language or completeness: the parity check judges completeness.

## contract-tools

One script, `contract-tools.py` in the tests folder, run from the project root. It finds the workspace through the `Contract-flow workspace:` line in `CLAUDE.md` or `AGENTS.md`, and reads the **Configuration** table above (script runner, exclusions, extra types).

**Agents write prose only**: Purpose, View, Notes, and the text of tickets. Everything structured goes through the tool, and every command that edits ends by running the lint on the result, so a mistake is reported at once.

| Command | What it does |
|---|---|
| `lint` | The checks above; regenerates links blocks and `INDEX.md` |
| `verify [--contract ID]` | Runs every scripted verification; `ai-check` and `covered-by` are reported as `JUDGE`, a stub as `FAIL` |
| `contract new <id> --name N --implements a,b --enforces x` | Refuses an ID that is not the name's; creates a skeleton with `_to be written_` sections and writes the other side of each edge |
| `contract keep-whole <id> --reason R \| --remove` | Records in the header (`kept_whole`) why a large contract is not split, or drops that decision |
| `contract rename <old> <new> [--name N]` | Renames the file and the tests folder, and every reference in contracts and tickets; sets `name` and the title to match the new ID (`--name` chooses the words; `<new>` equal to `<old>` changes only the name) |
| `edge add\|remove <parent> <child>` | Writes `enforces` on the parent and `implements` on the child |
| `files add\|remove <contract> <path>...` | Edits the files of an `enforces` |
| `root set\|unset <contract>` | Marks or unmarks a root |
| `folders` | For the repository root and each first-level folder, lists the contracts that cover it and how many files are named, covered as a block, off contract or not covered |
| `clause add <contract> <name> --text T --type TYPE [--on a,b] [--proves P] [--file F] [--covers c#k] [--ticket NAME]` | Adds the Clauses row (with `--on`, required on a contract that enforces contracts, forbidden on a leaf) and the Verification row, creates a **stub that fails** for a script or `ai-check` file, and with `--ticket` opens the ticket on the new clause |
| `clause enforced-on <contract> <name> --on a,b` | Sets the contracts a clause is enforced on; also adds the `Enforced on` column to a table that lacks it (the other clauses get `-` until set, and the lint lists them) |
| `clause rename <contract> <old> <new>` | Renames the rows, the verification file and every `<contract>#<old>` |
| `clause remove <contract> <name>` | Removes the rows and the file, and makes an open ticket on it `obsolete` |
| `ticket new\|log\|status\|direction\|reopen\|list\|sweep` | The only way to write tickets (see **Ticket format**) |
| `outside add <name> --type idea\|decision\|requirement\|uncontracted --description D [--risk R] [--scope S] [--status draft\|open] [--done D] [--todo T]` | Adds an entry file to `off_contract/` (an idea starts as `draft`, the others `open`, which needs a Risk); `edit` changes it, `status <name> draft\|open` moves it, `edit <name> --done D --todo T` records what was handled and what is left, `close <name> --resolution completed\|not_planned --note N` closes it, `reopen` reopens it, `list [--all]` prints them, `init` creates the folder, `migrate` turns an old `off_contract.md` and `T-off_contract` into entry files, `sync` regenerates the index; every change is logged |
| `doc new <name> --kind report\|research\|use-case\|reference --title T [--supports a,b] [--status draft] [--folder F]` | Creates `docs/<name>.md` (or `docs/<folder>/<name>.md`) with the front matter; `doc list` prints the index. The prose is written by hand. |
| `scope add\|remove\|clear\|list` | Keeps `scope.txt` |
| `scope check [entries]` | The parity check of the scope: verifies only the contracts it names (or the contracts that govern a file it names, never the root one) and the lint problems about them. A contract that passes leaves the scope; a failing clause gets a ticket (direction `escalate`, opened by `factory`), a ticket it opened closes when its clause passes again. Clauses verified by a judge are listed, not blocking. Exit 1 if something fails |
| `scope touch <path> [--dry]` | A file written by hand (the contract factory calls it): adds to the scope the contract it is, or the contracts that govern it. Prints JSON (`contracts`, `record`, `off_contract`, `locked`, `refused`); a contract held by a building stage is refused (exit 2) |
| `quote <contract>#<clause>` or `quote --all <contract>` | Prints the exact text of a clause as a quote, with the `path:line` of the contract. `--chat` is for a chat reply: the reference is a markdown link that opens the contract rendered; never use it in a ticket, stage or contract |
| `find <words>` | Searches clauses, purposes, notes and tickets for the words; each hit is printed as a quote. Exit 3 (`OFF CONTRACT`) when nothing matches |
| `which-contracts <path>...` or `--changed` | The contracts that govern each file, with their clauses as quotes. Exit 3 (`OFF CONTRACT`) for a file no contract governs; `EXCLUDED` for one the Configuration leaves out. `--changed` checks the files changed since `HEAD` and the untracked ones |
| `check-quotes [file...]` | Checks every quote block in contracts, tickets, stages, supporting documents and this README against the contracts. The lint runs it on all of them |
| `flow start <name>\|step <n> <title> [--of N]\|set [--name N] [--contract c#k] [--ticket T]\|stop` | Keeps the position of the flow in `flow.json` |
| `header --file <path[:lines]> --why <note> ...` | Prints the position header from `flow.json` and the contracts; exit 3 and no header if a file is off contract |
| `reply --contract <name>... --file <path>... --text <description> --option <proposal>...` | Prints the one fixed format of an in-contract reply: the description, a line, the numbered proposals, and at the bottom, after 📄, the contracts and files involved, one per line. Every contract name and every existing file path, also inside the description and the proposals, becomes a link that opens it. Works without a workspace too (nothing is then linked) |
| `reply --outside <name> --text T --option P...` | Prints the descriptive out-of-contract reply: `⚠️ OUT OF CONTRACT`, the `Description` and `Risk` of the `off_contract` entry, the description, the numbered proposals. It informs, it does not block: the user may continue |
| `summary` | Tickets by status and direction, scope, lint result, and whether anything is open |
| `report` | The facts (lint, open tickets, open entries, unfinished stages) as text to paste into the reply to the user. `lint`, `stage end`, `ticket status`/`reopen` and `ticket sweep` end with a block that tells the agent to write that reply: a turn ends with a message, not with a command. |
| `export [--out FILE]` | Writes as JSON the contracts (level, edges, files, `covers` (the one file or folder of a structural contract) and `path` (the contract's own file), Purpose, View), every clause with its verification, `Enforced on` and `covered-by`, the 🟣/🟡 citations of each View, the `off_contract` entries with their log, and the tickets with their log. Reads only, edits nothing; `contract-factory` draws it |
| `stage migrate` | Moves the handoffs of the first versions from `handoff/` into `stages/`, as they are (the lint leaves the files named by date alone) |
| `stage upgrade` | Rewrites the stages of the previous formats (Steps, Locks, Sessions; or without Description) in the current one; the content is the same. `outside upgrade` does the same for the entries of `off_contract/`. |
| `stage new <name> --summary S --description D \| --description-file F --goal G... [--contract c... --file f... --related NAME...]` | Writes a stage (`planned`): description (at least 200 characters, written as a handoff; the first log entry carries it), goals and the contracts it will work on (what governs the files named is included) |
| `stage list [--all]` / `show <name>` / `brief <name>` / `check [<name>]` | Lists the stages still open (all, with `--all`), prints one whole, prints its short card (summary, goals with progress, last steps, locks), or lists the locks and the stages that name the same contract |
| `stage begin <name> [--note N]` | Takes the locks (refused if another building stage holds one), opens a session: start time, snapshot, the conversation's name; prints the `CONTRACT_STAGE` to use |
| `stage did <name> --detail D \| --detail-file F --problem P --action A --result R` / `progress <name> <n or words> "text"` | Writes an operation as it is done: the whole description in words (at least 40 characters) and, written by the model from it, three one-line summaries: the problem, the action, the result (the factory shows them in the closed entry and the description when it is opened; `-` reads the standard input), or says how far a goal is. The tool refuses short or empty texts and prints back what it saved |
| `stage lock <name> <contract or file>...` / `unlock <name> [contract...]` | Takes more locks (refused if held), or releases them (all by default) |
| `stage changes <name>` | What the stage's sessions changed, from the snapshots, those inside its contracts apart from the rest |
| `stage end <name> --status complete\|incomplete\|abandoned [--summary S --reason R]` | Ends the session and the stage and releases the locks: end time, snapshot. The status is said by whoever closes it |
| `stage edit <name> [--summary S --goal G --drop-goal N --drop-step N --contract c --file f --related NAME --why W]` | Changes a stage; if it began, it warns and writes the change in the log |

## Quotes and position

What a contract says is shown only as a **quote**, in this form, printed by `contract-tools quote`:

```
quote — auth_session#session_expires (contracts/auth_session.md:42)
> The token expires after 15 minutes.
```

The text under `>` must be the clause's exact text; it may end with `…` only if what is kept is identical. The lint (`check-quotes`) fails a quote in a contract, ticket, stage, supporting document or this README whose reference does not exist or whose text differs, naming the file and line of the quote. A paraphrase is not a quote and is not written in this form. The line number is where the clause was when the quote was printed: it is not checked, because editing a contract moves lines.

Every reply of the agent about the system is printed by `contract-tools reply`, and has one of two forms and no other rule of form.

**In contract** (the default): a short description in plain language, a line, numbered proposals for what to do next, and at the bottom, after a line and 📄, the contracts and files involved, one per line, each a link that opens it (and every contract or file named in the description or the proposals is a link too). Out of contract, that list closes the reply too.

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

**Out of contract** (`reply --outside <name>`): a decision taken outside the contracts. It is **descriptive**, not prescriptive: it names the decision, states the risk of desynchronization, and the user may continue (now, or in batch before re-contracting). The `Decision` and `Risk` come from the `off_contract` entry; the proposals are free.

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

**Limits.** Nothing checks a chat reply automatically; the format printed by the tool and the rules in the skills are what keep the agent on the contracts' words. The checks that do run on their own are the lint on every document, and the **Hooks** setting for the files that change (`contract-tools which-contracts --changed` can be added there next to the lint).

## Ticket format

A clause ticket is created and changed **only with `contract-tools ticket`**, which writes the front matter and the log with the time. The agent writes the text of the four sections.

```markdown
---
id: T-timeout_too_long
status: open            # open | resolved | rerouted | obsolete
direction: code         # code | contract | escalate
contract: auth_session
clause: session_expires
---

# Sessions expire after one hour instead of 30 minutes

## Problem
<in plain words: what is wrong and why it matters>

## Conflict
- [auth_session](../contracts/auth_session.md): "A session expires after 30 minutes of inactivity."
- `src/auth/session.py:42`: `SESSION_TIMEOUT = 3600`

## Verification
<script or check run, and what it showed>

## Proposed direction
code: the contract reflects the agreed requirement; the constant is wrong.

## Log
- 2026-10-28T14:32 · parity-check · opened · code: verification fails
- 2026-10-28T15:10 · mr-wolf · status_changed · open -> resolved: constant set to 1800
```

**One ticket per clause**, for the whole life of the project. A clause that fails again reopens its ticket; `ticket new` on a clause that already has one reopens it (or says it is open) instead of creating a second.

**Log.** One line per event: `- <YYYY-MM-DDTHH:MM> · <who> · <event> · <detail>`, newest last, never edited.

| Event | Detail |
|---|---|
| `opened` | `<direction>: <reason>`. Always the first line, and only there. |
| `direction_changed` | `<from> -> <to>: <reason>` |
| `status_changed` | `<from> -> <to>: <reason>` |
| `reopened` | `<reason>`; the status becomes `open` |
| `note` | free text |

**States.**

| From | To | By |
|---|---|---|
| `open` | `resolved`, `rerouted`, `obsolete` | `ticket status` |
| `rerouted` | `resolved`, `obsolete` | `ticket status`; or `open` by `ticket reopen` |
| `resolved`, `obsolete` | `open` | `ticket reopen` |

**Sweep.** `ticket sweep` runs at the start of every parity check:
- an `open` or `rerouted` ticket whose clause or contract no longer exists becomes `obsolete`;
- an `open` ticket with direction `code` whose scripted verification now passes becomes `resolved`;
- a `resolved` ticket whose scripted verification fails again is reopened, with direction `code`.

**The lint** fails a ticket when: the file name, `id`, `status` or `direction` are off; the sections are not Problem, Conflict, Verification, Proposed direction, Log, or one is still `_to be written_`; the log is empty, a line does not follow the form, the first event is not `opened`, times go backwards, a step is not allowed by the table above or does not start from the state the log is in, a change has no reason, or `status` and `direction` do not match where the log ends; a second ticket exists for the same clause; an `open` ticket points at a clause that no longer exists; a reference in its text does not resolve.
