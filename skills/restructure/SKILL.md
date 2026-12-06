---
name: restructure
description: Observe the quality of the contract graph against a purpose and change its shape, never what the contracts say. Judges where the structure does not serve the purpose, offers two or three different structures, and applies the chosen one - which contracts exist, who implements and enforces whom, which files each covers, their names - then calls recontract for every text, clause or verification that must be written or moved. Also designs the graph of a project from requirements, and adds levels above existing contracts. Use when the contracts feel confused, unrelated to the project, too large, too few or too many, or must be reorganised.
---

# Restructure

Looks after the **shape** of the contract graph: which contracts exist, what they are called, which contracts each one `implements` and `enforces`, and which files each covers. It **never writes what a contract says**: Purpose, View, Notes, clauses and verifications belong to `recontract` (to `contractualize` for a contract written from sources).

While the flow is active, your replies and reports use the format of `contract-flow` (**Reply format**), printed by `contract-tools reply`.

## Before starting

Read the workspace `README.md` (find it through the `Contract-flow workspace:` line in `CLAUDE.md`/`AGENTS.md`). Its **Names**, **Contract graph** and **Lint** sections are binding. If there is no workspace, say so and stop.

If the request only changes what contracts say, invoke `recontract`. If it is to document files that have no contract, invoke `contractualize`.

## Quotes

When you say what a contract says, use `contract-tools quote <contract>#<clause>` and paste its output; never paraphrase it or write it from memory. Look contracts up with `contract-tools find` and `which-contracts` (exit code 3 and `OFF CONTRACT` mean no contract covers it: record it, see **Off contract** in the contract-flow workflow). Names are words, never codes.

## 1. Purpose

Ask what the structure must serve: for example finding one's way quickly, working on parts in parallel, knowing which contract answers for a file, writing a shared requirement once, or a new part of the project. Take it from the request if it is already clear. Without a purpose there is no way to judge a structure.

## 2. Observe

Read the graph and `contracts/INDEX.md`, the files of the repository (to see where things live, not to document them), the existing documentation of the configuration and the requirements the user gives. Run `contract-tools folders` and `lint`. Look for:
- contracts that gather files from folders far apart, and folders whose contracts are spread over unrelated branches
- folders covered only as a block, where no contract says anything about their files
- contracts with parts that are understood and changed independently (see **Large contracts** in the README)
- contracts that only restate their parent, requirements repeated in several contracts, names that do not say what is covered

## 3. Judge and propose

Say where the structure does not serve the purpose, naming the contracts and files. If it already does, say so and change nothing.

Otherwise offer **two or three different structures** of the real project (for example following the folders, following the subjects, or folders at the top and subjects below). For each, draw the tree in `mermaid` and say what moves, what it makes clearer and what it costs, including what `recontract` would have to write. Recommend one. No shape is imposed: the repository has its root contract (structural, named after the repository folder) and no file is left uncovered; the rest is the user's choice. A contract that covers one file or folder is *structural* and takes its name; any other is *conceptual*. Offer structural contracts only as far as they help (a folder says what must be inside, its contracts are the ones that respect it) and keep the subjects that cross files as conceptual contracts. When a contract covers one file or folder, name it after it (`contract rename`); when it covers a folder's files one by one, say whether it should be the folder's contract.

## 4. Agree

Develop the structure the user picks; if none fits, ask which branch is wrong and redraw. Invoke the `mattpocock-skills:grilling` skill on the structure only. Then show the full list, without writing anything until the user confirms:
- every contract kept, created, renamed, merged, split or removed, with its kind and a one-line purpose
- every edge and every file that changes, and which contract covers each file afterwards: none may be left out
- every clause that must move, from which contract to which

## 5. Apply the shape

Change the graph only with `contract-tools contract new|rename`, `edge`, `files` and `root`, never by editing headers by hand. A new contract is a skeleton. Remove a contract only after `recontract` has moved its clauses.

## 6. Call recontract

Invoke `recontract` with the writing list: the new contracts to write in full (`contractualize` for those written from code or documents), the clauses to move, the `covered-by` and `Enforced on` rows to fix, and the Views, Purposes and names that no longer match. State the decisions already confirmed, so they are not asked again. If writing shows that the shape is wrong, return to step 3.

## 7. Check and hand over

Add every contract touched to the scope. Run `contract-tools lint`; do not finish while it reports a problem (orphans are expected only while building bottom-up, and are listed). Then list what changed in the structure and what was written.
