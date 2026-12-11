# Context

Glossary of the oleander-ai-toolkit domain.

## Toolkit

**Skill**
A single, reusable capability: what the AI does and which tools it uses. Not tied to any one workflow.

**Workflow**
A step-by-step method that orchestrates several skills toward a larger goal. Owns only the orchestration, not the capabilities.

**Spec file**
The document a skill attaches to for its input and state. Chosen by the workflow that invokes the skill, or by the user when the skill runs standalone.

**External skill**
A skill a workflow relies on that is not part of this toolkit. Listed as a prerequisite and must be installed beforehand.

**Handoff**
The document of the first versions that captured where a workflow stopped, so a fresh session could resume it. Replaced by the **stage**; the old files live in `stages/`, named by date.

**Stage**
A piece of the work, one file in the workspace's `stages/`: a summary, goals with how far each is, the steps taken (short lines, written as they are done: descriptive, not a plan), the contracts it holds locked and the sessions or subagents that worked on it. Its name is its identity, its creation time its order, `related` ties it to other stages. Its status is planned, building, complete, incomplete or abandoned (with the reason), said by whoever closes it. Stages going in parallel hold **locks** on the contracts they work on (the files a contract covers are locked with it), so two do not write the same contract.

## Learning

**Atom, noise, lost, outside**
The outcomes of a piece of source in `compress`: an atom is information that stays, in the shortest sentence that keeps its meaning, with its place. Noise is text with no information, discarded with a reason. Lost is information the user accepts to sacrifice (lossy mode only). Outside is the part of the source the user did not choose to compress.

**Visualization**
A skill that reads a `compress` report (`from`) and writes its own JSON, drawn by its own `renderer.js` through the shared page in `compress/tools/`. `summarize` and `stoplight` are the two so far.

**Fact, interpretation, supposition, reasoning**
The claim types of the `stoplight` visualization: green when the source strongly supports it, yellow when it is the user's rework, red when it is strong for the user and weak in the source. A reasoning derives a new claim from existing ones.

**Live mode**
A way a skill changes how the agent talks and reasons in the conversation, with no report and no file. It starts and ends on the user's words and lasts while its rule stays in the context. `stoplight-live` is one: concise, every statement carries its type.

**Gap**
Where a source jumps or is silent: an atom with no stated cause, a conclusion without premises, a jump between two atoms. `stoplight` finds them and proposes completions typed I or S, never F.

## Contracts

**Contract**
A readable document about one part of the system, written in simple language and shown through diagrams (the View is explanatory text and diagrams only, longer than the Purpose, with diagrams that grow downwards, and where every use of a clause or of a term defined in Notes is a link to the section that defines it (added by the lint), that cites only its own clauses and those of its direct parents, and every one of them of the contract (marked 🟡) and every parent clause enforced on it (marked 🟣); any table, tree or snippet becomes a clause), plus the clauses it imposes on the files it enforces. It has a fixed header (`name`, `implements`, `enforces`, and `root: yes` on a root) and five sections in a fixed order: Purpose, View, Clauses, Verification, Notes (optional). Only these are rigid; the content inside is free. It leaves no grey zone: everything the parts do or expose is covered by a clause or declared out of the contract. Design decisions are part of the contract at the right abstraction level, never standalone documents. A contract made only of headings and a few lines is a defect.
_Avoid_: spec (a spec file is any skill's input; a contract is specifically documentation with obligations).
**Enforced file**
A file or folder a leaf contract binds, listed in its `enforces` field so a person or an agent can navigate from the contract to what it governs. Enforced files never point back to their contract.
**Structural contract / conceptual contract**
A contract that covers exactly one file or folder (`./` for the repository counts) is structural and is named after what it covers; any other, covering several files or folders or none, is conceptual. Both are about meaning: the word only says how much each covers. The root contract is structural, covers `./` and is named after the repository folder. A folder's contract says what must be inside it, and the contracts of what is inside respect it.
**Name**
How clauses and tickets are identified: at most 3 words joined by `_`, in the language of the project, describing what they mean. Never a number. A clause name is unique in its contract, a ticket name in the project.
**Verification**
How a clause is proven: one row per clause in the Verification section, with a type from a closed list (`unit`, `interface`, `integration`, `end-to-end`, `script`, `ai-check`, `covered-by`; a project may add more) and a file in the tests folder chosen at setup. Scripts are deterministic and pass on exit code 0; `ai-check` is a check file judged by the model with cited evidence, used only when no script can decide; `covered-by` names the clauses of enforced contracts that satisfy a clause of a root or intermediate contract. A clause with no verification is not accepted.
**Clause**
A single checkable fact a contract imposes on its enforced files, precise enough to leave no grey zone. Coarse at high levels, exact at the leaves. Referenced as `<contract id>#<clause name>`; tickets point to the clause violated.
**Contract tools**
The one script, `contract-tools.py` in the tests folder, that does everything a script can decide: `lint`, `verify`, and the commands that write tickets, the `off_contract/` register, clauses, edges, scope and handoff. Agents write prose; every structured part goes through it, and each editing command ends by running the lint.
**Contract lint**
The `lint` command of contract-tools. It checks the rigid parts of the template (header, graph, sections, names, verification rows, stale verification files, size), every reference in contracts and tickets (links, paths, `contract#clause`, `file:line`), coverage of the repository (each file not excluded is covered by a contract or recorded in `off_contract/`, otherwise `OFF CONTRACT`) and the root contract, the `off_contract/` register, and tickets (format, log, states). It regenerates the links block of every contract and `contracts/INDEX.md`. A contract that fails it goes to contract refinement before any other check.
**Stub**
A verification created by `clause add` that fails until it is written ("not written yet"). It makes a clause with no code or no check yet visible as a failing clause with a ticket, never a silent gap.
**Sweep**
`ticket sweep`, run at the start of every parity check: closes as `obsolete` the tickets whose clause is gone, as `resolved` the code tickets whose verification now passes, and reopens the resolved ticket whose verification fails again. The flow ticket is exempt.
**Workspace**
The single folder where a workflow keeps its contracts, the `off_contract/` register, the supporting documents under `docs/`, tickets and stages, together with a README explaining the flow, the formats and the configuration. Its location, and that of the tests folder, are always chosen at setup.
**Contract graph**
All contracts of a project, in one flat folder, linked as a directed acyclic graph by two header fields written on both sides of every edge: `implements` (the parent contracts, none on a root) and `enforces` (the child contracts, or for a leaf the files). A contract can have several parents, so a shared requirement (security, quality) is written once as its own contract. A contract's ID is its file name without `.md` (e.g. `auth_session`).
**Root**
A contract with `root: yes`: it implements nothing and enforces contracts or files. A project can have several.
**Leaf**
A contract that enforces only files of the project, never contracts. Other contracts may enforce contracts, files or both. Coverage counts every enforced path.
**Intermediate contract**
A contract that implements parents and enforces only contracts.
**Orphan**
A contract with no parent that is not a root. The lint rejects it; it exists only while building bottom-up, until a parent is added.

**Abstraction level**
How far a contract is from the roots: computed by the lint as the longest chain of `implements` upwards, never written or named, and shown in `contracts/INDEX.md`. Deeper contracts are more detailed and cover less. Because a contract may have several parents, the level is a property of the graph, not of a folder. A contract too large to read in one go is split into an overview and contracts that take the detail.
**Coverage**
Every file of the repository is covered by at least one contract, which enforces the file or a folder containing it. Only what the workspace configuration names as **Excluded** is left out and ignored by parity checks.

**Off contract**
An entry of the register `off_contract/` (one file `O-<name>.md` each, mandatory in every workspace): an idea being explored (`idea`), a decision taken outside the contracts (`decision`), a new requirement not yet contracted (`requirement`), or a file no contract covers (`uncontracted`). It has a status (`draft`, `open`, `closed` with a `resolution` `completed` or `not_planned`) and a log, and is never deleted: closed entries are the history. A record, not an obligation: it is written down with its risk of desynchronization, the user may continue (now or in batch before re-contracting), and an `open` entry stays until it is re-contracted or accepted and closed. Its `Done` and `Todo` sections are the source of truth of what was handled and what is left; the handoff points to them. *Tertium non datur*: everything discussed is in a contract or in this register. Every file the lint finds uncovered must be recorded as `uncontracted`, otherwise it reports `OFF CONTRACT`.
**Flow ticket**
**Supporting document**
A report, research note, use case or reference under `<workspace>/docs/`, with front matter (`title`, `kind`, `supports`, `date`, `status`). It is evidence, not an obligation: a decision or a requirement lives in a contract or in `off_contract/`, never only in a document. A final document supports at least one contract, or is a reference; a draft may still be unattached. The lint checks its front matter, links and quotes and regenerates the index in `docs/README.md`.
**Notes**
The optional last section of a contract, listing each term, function or name used in it whose meaning the text does not explain.
**Contractualizing**
Writing one contract from listed sources (code, documents, contracts): every source read, every responsibility documented, every clause given a verification. Repeated for each part of a repository, then grouped under parents by `restructure`.
**Statement check**
The procedure that runs, while contract-flow is active, before the agent answers any question or request about the system: search the contracts by quote (`find`, `which-contracts`), then compare the request with the quotes found and with the code they enforce, with one of three outcomes (`compatible`, `contradicts`, `undecidable`). If no contract covers it, the agent announces `off contract` and records the decision, file or requirement in `off_contract/`; the user may continue, now or in batch before re-contracting. Any difference found, accepted or postponed, becomes a ticket at once.
**Quote**
The exact text of a clause, printed by `contract-tools quote` as a block (`quote — contract#clause (path:line)` and the text under `>`). The only way the agent shows what a contract says: never from memory, never paraphrased. The lint rejects a quote in a document whose text differs from the contract.
**Position header**
The block printed by `contract-tools header` from the flow state (`flow.json`) and the contracts: flow, step, contract and clause, ticket, scope, files treated. Available on request; no longer required in replies.

**Reply format**
The fixed form of an agent reply while `contract-flow` is active, printed by `contract-tools reply`. **In contract** (default): the contracts and files involved after 📄, each a link that opens it, a line, a concise description in plain language, a line, numbered proposals. **Out of contract** (`--outside <name>`): a `⚠️ OUT OF CONTRACT` banner, the `Decision` and `Risk` of the register entry, the description and the proposals; it describes the risk of desynchronization and lets the user continue, it does not prescribe. Nothing else is imposed on the wording.

**Parity**
The state where a contract and what it covers agree 1:1. Checked contract ↔ the contracts it enforces (their written clauses cover its clauses) and, for leaf contracts, contract ↔ code. Gaps, outdated contracts and off-template contracts are not parity problems: they are solved by recontracting. A higher-level contract cares only that its own statements hold, not how lower levels achieve them; verifying it may still require inspecting everything beneath it.

**Ticket**
A discrepancy between a contract and the code, recorded the moment any skill or the statement check finds it, without asking. Identified as `T-<name>` (a name, see above). There is **one ticket per clause** for the whole life of the project: it is reopened, never duplicated. There is no other kind: what is outside the contracts is an entry of `off_contract/`, not a ticket. A ticket is written only with `contract-tools ticket`, which keeps a log of timestamped events (`opened`, `direction_changed`, `status_changed`, `reopened`, `note`) that the lint checks against the header. Implementing new work and fixing errors are both done by resolving tickets. Each ticket has a direction, decided when it is created:
- **code**: the code must change to honour the contract.
- **contract**: the contract itself must change.
- **escalate**: a higher abstraction level must be re-examined first.

A ticket's status is one of:
- **open**: created when the discrepancy was found, not yet resolved. Can be reopened from any other status.
- **resolved**: the discrepancy is gone; the ticket's log says how.
- **rerouted**: could not be resolved without changing a contract; its direction changed and it went back to recontracting.
- **obsolete**: a contract changed and the discrepancy no longer exists (set by the sweep, or by the user with a reason).

_Avoid_: issue, bug (those may exist in the project's own docs with other meanings).

**Scoped parity check**
A parity check limited to the contracts whose responsibility is affected by a change: the changed contract, all its descendants (through `enforces`) and all its ancestors (through `implements`, every parent). The change is known from the flow itself (contracts recontracted, files touched while resolving tickets) or stated by the user. Full checks of the whole graph are rare, because high-level contracts are coarse.

**Alarm**
The moment, while resolving a ticket, when the chosen solution turns out to cost substantially more (or differently) than estimated. By default work stops and a new set of weighed alternatives is proposed to the user; in autonomous mode the lowest-cost alternative is applied and logged instead.

**Restructuring**
Changing the shape of the contract graph for a purpose: designing it from requirements, adding parents above contracts written from code, or creating, merging, splitting, renaming and re-linking contracts. It writes no content. Rare and broad.
**Recontracting**
Changing what contracts say. Frequent and narrow; also does the writing a restructuring needs.

**Stable project**
A project in which every contract passes the lint, every clause passes, no `off_contract/` entry is `open` and no ticket is open or rerouted.
