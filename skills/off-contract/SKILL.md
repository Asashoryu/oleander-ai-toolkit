---
name: off-contract
description: Keep the off_contract register (ideas, decisions, requirements and uncontracted files that sit outside the contracts) complete and current. Reads the register, the conversation and the contracts, then adds new entries and edits existing ones (an idea evolving, a draft decided, an entry that a contract now encodes). Called automatically by contract-flow, or by the user ("off contract", /off-contract) to be explicit.
---

# Off contract

Keeps the register `<workspace>/off_contract/` true to what was said. It is the other half of *tertium non datur*: every decision, requirement, constraint or idea discussed is in a contract or in the register. This skill makes sure the second half is not left behind.

It **writes only the register**, and only with `contract-tools outside`. It never writes a contract (that is `recontract`) and never changes the shape of the graph (`restructure`).

While the flow is active, your replies and reports use the format of `contract-flow` (**Reply format**), printed by `contract-tools reply`.

## When it runs

- **Automatically**, from `contract-flow`: when the user raises an idea, decision or requirement that is not going into a contract now; at the end of step 2 (after `recontract`); after a parity check that printed `OFF CONTRACT`; and before every `contract-handoff`.
- **By the user**, to be explicit: they say "off contract" or type `/off-contract`, with an optional focus ("only the pricing ideas", "close what is encoded"). Then it runs even outside the flow.

## Before starting

Find the workspace (the `Contract-flow workspace:` line in `CLAUDE.md`/`AGENTS.md`, or a `README.md` with `<!-- contract-flow-workspace -->`) and read its `README.md`, **Off contract** and **Names**. If `off_contract/` is missing, create it (`contract-tools outside init`); an old `off_contract.md` is migrated (`outside migrate`).

## 1. Read

1. `contract-tools outside list --all`, and open the entries that may be touched (`off_contract/O-<name>.md`): description, risk, scope and Log.
2. `contract-tools lint`: every `OFF CONTRACT` line is a file nobody records.
3. What was said: the conversation since the last run (or all of it, when the user calls it by hand). Take out every idea, decision, requirement and constraint that was **not** written into a contract. Check each with `contract-tools find <words>` and `which-contracts`: if a contract already says it, it is not off contract.
4. For each existing entry, check it against the contracts (`find`, `quote`): is it now encoded, contradicted or still standing?

## 2. Decide what changes

Sort what you found into:

| Case | Change |
|---|---|
| Something discussed, in no contract and no entry | **add**: an undecided idea is `draft` (no risk needed); a decision, a requirement or an uncontracted file is `open`, with its risk |
| An existing entry the discussion refines or contradicts | **edit** its description, risk or scope; the Log keeps the earlier text's trace |
| A `draft` the user decided to keep outside the contracts | **status** `open` (needs a risk) |
| An `open` entry a contract now encodes | **close** `completed`, the note names the contract |
| An entry the user dropped, or that no longer matters | **close** `not_planned`, the note says why |
| Two entries saying the same thing | edit the one that stays, close the other `not_planned` with a note pointing to it |
| An `OFF CONTRACT` file nobody records | **add** `uncontracted`, with its scope |
| A closed entry whose subject came back | **reopen** |

Names follow **Names** (1 to 3 words). An entry is one thing: do not bundle two ideas in one.

## 3. Apply

- **Record without asking:** adding an entry and refining one. Not recording is the one thing the rule forbids, and nothing is lost: an entry can always be edited or closed.
- **Ask before:** closing an entry (especially `not_planned`), reopening one, and moving a `draft` to `open`. These are the user's decisions, not yours. Put them to the user as one numbered list, each with your recommendation, and apply the ones they confirm.
- **Keep `Done` and `Todo` of every entry you touch.** They are the source of truth of what was handled and what is left, and the handoff reads them there: `outside edit <name> --done "<what was done and how, in this session>" --todo "<what is left>"` (`add` takes them too). Do it for every entry the session worked on, not only the ones you change here.
- Use `contract-tools outside add|edit|status|close|reopen`: each change is logged. Never edit the files by hand and never delete an entry for a real idea (only a mistaken one: `outside remove`).

## 4. Hand over

Run `contract-tools lint` and `contract-tools summary`. Tell the user, briefly:
- the entries **added**, **edited**, **closed** and **left alone**, each as its name and one line;
- how many entries are `open` (the project is not stable while any is) and how many `draft`;
- what you asked and is waiting on them.

If a closed entry or an open one now calls for a contract (a decision that should stop being a decision), say so and offer `recontract`; do not write it yourself.
