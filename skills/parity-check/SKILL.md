---
name: parity-check
description: Verify contracts against the files they enforce: run the lint and the ticket sweep, run each clause's verification, find every off-contract file and decision and every gap in a contract, and open a ticket for every discrepancy. Use after contracts or code change, or to check whether a project is stable.
---

# Parity check

Finds where contracts and the files they enforce disagree. It never fixes anything: it finds, and records every discrepancy as a ticket.

While the flow is active, your replies and reports use the format of `contract-flow` (**Reply format**), printed by `contract-tools reply`.

## Before starting

Read the workspace `README.md` (find it through the `Contract-flow workspace:` line in `CLAUDE.md`/`AGENTS.md`). Its **Names**, **Contract graph**, **Contract format** (with **Verification** and **Lint**), **contract-tools** and **Ticket format** sections are binding.

## Quotes

When you say what a contract says, use `contract-tools quote <contract>#<clause>` and paste its output; never paraphrase it or write it from memory. Look contracts up with `contract-tools find` and `which-contracts` (exit code 3 and `OFF CONTRACT` mean no contract covers it: record it, see **Off contract** in the contract-flow workflow). Names are words, never codes.

## 1. Decide the scope

The scope is given by whoever invokes the check:
- contracts that changed
- files that changed, mapped to the contracts that enforce them
- contracts or paths the user names

Extend it with every descendant of those contracts (through `enforces`) and every ancestor (through `implements`: every parent, up to the roots). Check the whole graph only when asked.

## 2. Sweep and lint (mechanical, first)

Run these from the project root with the configured script runner. The tool does the counting; you do not repeat it by hand.

1. `contract-tools ticket sweep`: tickets whose clause or contract no longer exists become `obsolete`, `open` code tickets whose verification now passes become `resolved`, and `resolved` tickets whose verification fails again are reopened. Report what it changed.
2. `contract-tools lint`. Every contract it reports with `FAIL` is **off-template**: do not check it further, and do not open tickets for it. It goes to `recontract` (report 2 below). Continue with the contracts that pass. A document under `docs/` it reports (front matter, `supports`, link or quote) is fixed in the document, not by a ticket.

## 3. Coverage (mechanical)

The lint already printed it: every `OFF CONTRACT` line is a file of the repository (not excluded) that no contract covers and that is not in `off_contract/`. A `FAIL` for an enforced path that does not exist is a discrepancy. Report the counts the tool printed; do not compare lists by judgement.

For each `OFF CONTRACT` file that is not recorded, run `contract-tools outside add <name> --type uncontracted --description "<what is outside>" --risk "<why it drifts>" --scope <path>`: that records it, so nothing is lost. Offer `contractualize` to contract it; when it is contracted, close the entry as `completed`.

## 4. Verify each clause

Run `contract-tools verify` (add `--contract <id>` for each contract in scope). It runs every scripted verification and prints one line per clause:

| Line | Meaning | What to do |
|---|---|---|
| `PASS` | the script exited 0 | nothing |
| `FAIL` | the script failed, is missing, or is a stub | a discrepancy |
| `JUDGE` | `ai-check` or `covered-by`: no script can decide | judge it yourself, as below |

| Type | How to judge | Passes when |
|---|---|---|
| `ai-check` | Follow the check file: look where it says, test every criterion. | Every criterion is met, with path and line cited. If you cannot cite, it fails. |
| `covered-by` | Read the clauses it names in the contracts below, in their written form, and judge whether together they satisfy the clause. Do not read the code: the leaves prove it. | The named clauses cover every part of the clause, with their text cited. |

A clause whose verification is missing is off-template (the lint already caught it).

## 5. Check the contracts themselves

For each conforming contract in scope:
- **Implements**: it contradicts no clause of any contract it `implements` (every parent), and every clause of a contract that enforces contracts is covered by clauses of those contracts.
- **Completeness (`ai-check`)**: read the enforced files and look for anything they do, expose, accept, return or refuse that no clause covers, or that the View does not show. For every clause the View cites (its own and its parents' enforced on it), judge that the View says what the contract does about it, not just names it; a bare citation is a gap. Name each gap. A contract made of headings and a few lines is a gap. Gaps are never code tickets: they go to `recontract`.
- **Size**: a `NOTE` of the lint about a large contract is not a discrepancy: the contract is conforming, check it like the others, and open no ticket for its size. For each note, judge the question in the README (**Large contracts**) — has it parts that are understood and changed independently? — and report your answer with its reason. A contract with `kept_whole` was already decided: raise it again only if it has gained an independent part.
- **Notes**: terms used without explanation and missing from **Notes**.

## 6. Report and tickets

**Every discrepancy becomes a ticket now, without asking.** For each clause that failed or was judged failing, run `contract-tools ticket new <name> <contract> <clause> --direction <d> --reason "<why>"` with `--problem`, `--conflict`, `--verification` and `--proposal` filled in plain words (the conflicting contract text as a quote, and the enforced file with path and line, the verification run and its output). The name follows the **Names** rules. If the clause already has a ticket, the tool reopens it or says it is open: never a second one. The direction is `code` (the files must change), `contract` or `escalate` (decided higher in the graph). The user may change a direction afterwards (`ticket direction`) or close a ticket as `obsolete` with a reason (`ticket status`), but a discrepancy is never left without a ticket. If the invoker asked for a report only, say so in the report and open nothing.

A gap (something the files do that no clause covers) has no clause to hang a ticket on: send it to `recontract`, which adds the clause with `clause add --ticket`, creating a failing stub and its ticket together. A file no leaf enforces is not a clause ticket either: it is an `off_contract` entry of type `uncontracted`, which keeps it visible while it is `open`.

Report:

1. **Tickets** opened or reopened, and those the sweep changed.
2. **For `recontract`**: off-template contracts (the lint output), gaps, missing notes, and, for each large contract the lint noted, whether to split it or keep it whole.
3. **Off contract**, each entry with the contract that should cover it (existing or new); say whether it was already recorded or was added by this check.
4. **Docs**: the documents the lint reported, and the index it regenerated.
5. A one-line summary from the tool: contracts conforming / total, files covered / total, off-contract entries, docs, clauses passed / failed / judged.

The project is **stable** only if a full check finds every contract conforming, no `FAIL`, no gap, no `off_contract/` entry `open`, every judged clause holding, `contract-tools summary` shows no `open` or `rerouted` ticket, and the scope is empty.

**The scope is what is left to check.** When a contract passes this check (lint, scripted clauses, and the clauses you judged), take its entries out: `contract-tools scope remove <contract or file>` (the scripted part alone is `contract-tools scope check`, which does it for the contracts that pass and opens a ticket for a clause that fails). After a full check that passes, `contract-tools scope clear`. A contract that fails keeps its entry. Do not leave entries behind for contracts you checked: the project is not stable while the scope holds one.
