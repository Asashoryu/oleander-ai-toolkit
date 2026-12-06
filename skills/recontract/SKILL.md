---
name: recontract
description: Change what contracts say - Purpose, View, clauses, verifications, Notes - for a specific task (a new requirement, a correction, a contract or escalate ticket), after grilling the user on the change, keeping the documentation complete, with no grey zone, and every clause verified. The only skill that rewrites contracts; restructure calls it when a change of shape needs writing. Also brings a contract back to the template when it fails the lint, and fills gaps found by a parity check. It does not change which contracts exist or how they are linked (restructure).
---

# Recontract

Changes **what contracts say**. The **shape** of the graph (creating, removing, renaming, merging or splitting contracts, changing who implements whom, adding levels, moving files between contracts) belongs to `restructure`. The test: after the change, are there the same contracts, with the same links? If not, it is `restructure`'s job.

While the flow is active, your replies and reports use the format of `contract-flow` (**Reply format**), printed by `contract-tools reply`.

## Before starting

Read the workspace `README.md` (find it through the `Contract-flow workspace:` line in `CLAUDE.md`/`AGENTS.md`). Its **Names**, **Contract format** (with **Verification** and **Lint**) sections are binding.

## Quotes

When you say what a contract says, use `contract-tools quote <contract>#<clause>` and paste its output; never paraphrase it or write it from memory. Look contracts up with `contract-tools find` and `which-contracts` (exit code 3 and `OFF CONTRACT` mean no contract covers it: record it, see **Off contract** in the contract-flow workflow). Names are words, never codes.

## 1. Understand the input

The input is one of:
- a **requirement** or statement from the user (new, changed or removed behaviour)
- one or more **tickets** with direction `contract`, `escalate` or status `rerouted`
- an outdated contract found to disagree with code that is right
- a contract that **fails the lint (`contract-tools lint`)**, or has a **gap** (something the enforced files do or expose that no clause covers), reported by a parity check
- one or more entries of `off_contract/` to re-contract (an idea, a decision, a requirement or an uncontracted file)
- a **writing list from `restructure`**: new skeletons to write in full, clauses to move between contracts (`clause add` on the new one with the same text and verification, moving its file, then `clause remove` on the old one, updating every reference), and texts that no longer match the new shape. Do not ask again what is already confirmed there

Find the contracts involved and read them with the files they enforce. For an `escalate` ticket, start from the contracts it `implements` and keep climbing through every parent while the problem is really decided higher up.

## 2. Grill the change

Invoke the `mattpocock-skills:grilling` skill. Settle, for each contract involved:
- what changes in the documentation (**Purpose**, **View**, **Notes**), not only in the clauses; for an off-template contract, which parts are missing or misplaced and what goes there
- which clauses are added, reworded or removed, and how each is verified (type from the closed list)
- that no grey zone remains: every responsibility, input, output, error and configuration at this level has a clause or is declared out of the contract
- whether the contracts it enforces, and the ones that implement it, must change too (list them), and whether a clause shared by several contracts (security, quality) should be changed once in its own contract
- whether the contract gains a part that is understood and changed independently and so needs a new level, or the change otherwise alters the shape: then invoke `restructure`, which calls this skill back for the writing. Growing is not enough (see **Large contracts** in the README): if the lint notes its size and its pieces are homogeneous, ask the user to keep it whole and record why with `contract-tools contract keep-whole`

Work from the highest affected contract downwards, through every parent branch. Do not write until the user confirms.

## 3. Write

- Edit the contracts following the contract format and its writing rules: update the View's text and diagrams (and its citations: every own clause and every parent clause enforced on it is cited in backticks as `contract#clause`, with 🟣 before a parent's clause and 🟡 before its own) (diagrams grow downwards: `TD`, at most 4 nodes side by side) so the contract still documents the files it enforces completely, in simple words; what is not text or a diagram is a clause, not View content. A contract that was off-template is rewritten into the template (fixed header, then Purpose, View, Clauses, Verification, Notes), proposing a name for every clause and getting it confirmed. Never rename a surviving clause without updating every reference to it.
- **Structured parts go through `contract-tools`, never by hand**: `clause add|enforced-on|rename|remove`, and `files add` for a new file that belongs to an existing contract. You write only the prose (Purpose, View, Notes), citing only the contract's own clauses and those of the contracts above it (never a child's, a sibling's or an unrelated contract's); the lint adds the links to clauses (to the Clauses section) and to the terms of Notes (to the Notes section), so write a clause or a term plainly, spelled as it is defined, and never write those links by hand. If you remove the last term of Notes, fix the links that still point to it (the lint lists them). A clause added for a gap is created with `clause add ... --ticket <name>`, which makes a stub verification that fails and opens its ticket at once. Write the real verification into the stub afterwards.
- Keep the `covered-by` rows of the parents of any clause you changed correct (`clause add` on the parent, or `clause remove` and add), and the `Enforced on` of every clause of a contract that enforces contracts (`clause add --on`, `clause enforced-on`). When you add or change a clause of a parent, the View of every contract it is enforced on cites it afterwards: the lint lists those that do not. When you add a clause to a contract, its own View cites it too.
- When the change encodes an entry of `off_contract/` (a `decision`, `requirement` or `uncontracted` file), close it with `contract-tools outside close <name> --resolution completed --note "<the contract that now covers it>"` once the contract covers it (an idea or requirement dropped: `--resolution not_planned` and the reason). The `open` entries are the batch to re-contract; closed ones stay as history.
- If a supporting document under `docs/` describes what you changed, update it; if the change replaces it, set `status: superseded`. A document is evidence, never the contract itself.
- Run `contract-tools lint` (see **Lint** in the README); it rewrites the links blocks and `INDEX.md`. Do not finish while a contract you touched fails it. Add each contract you changed to the scope: `contract-tools scope add <id>`. A contract written in an older format (`realizes`, nested folders) fails the lint: bring it to the current template, and flag a move out of a subfolder to the user.
- Show the clauses you change as quotes (`contract-tools quote`) before and after the change.
- For each input ticket, use `contract-tools ticket log` to say what changed. If the contract change removes the discrepancy, `ticket status <id> resolved`; if the clause is now right and the code must follow, `ticket reopen` then `ticket direction <id> code`. `ticket sweep` closes tickets whose clause no longer exists.

## 4. Hand over

List the contracts and verifications changed.

*Tertium non datur*: every decision, requirement or idea raised while grilling the change is now in a contract or in `off_contract/`. Whatever the user decided to leave out of the contracts goes into the register (invoke `off-contract`, or `contract-tools outside add`) (an `idea` if not decided, else its description and risk), never only in the conversation.
