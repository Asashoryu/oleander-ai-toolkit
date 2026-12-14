---
name: reinit
description: Initialise contract-flow in a project from zero, or enforce the new version of contract-flow on a project that already has it. Sets up the workspace (contracts, tickets and handoff folders, a tests folder with the contract tool, a README explaining the flow, the contract format and the configuration), changes its configuration, or brings an existing workspace to the current tool, rules and skill names. Use when starting contract-flow in a project, after the toolkit changed, or to change the configuration.
---

# Reinit

Sets up the workspace that the contract-flow skills share. It configures and explains the flow; it does not write contracts.

## 1. Look for an existing workspace

Check, in order:
1. A line `Contract-flow workspace: <path>` in the project's `CLAUDE.md` or `AGENTS.md`.
2. Any `README.md` containing `<!-- contract-flow-workspace -->`.

If one exists, show its configuration and ask which of these the user wants, then do only that and stop:
- **Change the configuration**: edit only the **Configuration** section (and move folders if a location changed).
- **Update the workspace**: bring it to what the toolkit now ships, as in **Update an existing workspace** below. Offer this first when the tests folder has a `contract-lint.py`, has no `contract-tools.py`, or `contract-tools.py --version` is lower than the same command on `templates/contract-tools.py`.

## 2. Ask the setup questions

Explore the project first (folder structure, languages, build and test tools, existing docs) so every question comes with a concrete suggestion. Ask them together, numbered, each with your recommended answer. There are no defaults: every answer comes from the user.

1. **Workspace location.** Where contracts, tickets and stages go.
2. **Tests folder.** Where verification scripts and check files go: inside the workspace, or in the project's own test folder.
3. **Script runner.** How verification scripts are run, matching what the project already uses (e.g. `bash`, `pwsh`, `python`, `node`, `npm test --`). `contract-tools.py` is a Python script (`python3 -I`), so Python 3 is needed for it whatever the runner.
   **Extra verification types** and **hooks** (CI, pre-commit) where verifications should also run: ask, suggesting none if the project has neither.
4. **Excluded.** Every file of the repository must be covered by a contract. Which paths are left out (generated code, vendored libraries, environments, build output…)? Name each one: nothing is excluded silently.
5. **Existing documentation.** List what you found (specs, ADRs, PRDs, issue folders…) and ask what each contains and which kind it is (`report`, `research`, `use-case`, `reference`). Supporting documentation lives in `<workspace>/docs/`: propose to **move** each document there and ask before moving. A subfolder is optional; use one only when the user wants it, and never create an empty set of folders. Never delete. If a document must stay outside, record it in the **Existing documentation** setting with the reason; everything else goes inside `docs/`.

## 3. Create the workspace

```
<workspace>/
├── README.md        from templates/README.md, Configuration filled in
├── off_contract/    the register of what is outside the contracts: one file per entry, created with `contract-tools outside init`
├── docs/            supporting documentation, with README.md from templates/docs/README.md
├── contracts/       one folder, no subfolders
├── tickets/
└── stages/          the stages of the work: goals, sessions, changes (old handoffs live here too); created with the first one
<tests folder>/      created if missing, with contract-tools.py copied from templates/
```

Copy `templates/contract-tools.py` into the tests folder, and create the register with `contract-tools outside init`; copy `templates/docs/README.md` into `<workspace>/docs/`. Move the existing documents the user confirmed into `docs/` (flat, or in a subfolder the user chooses), each with its front matter; do not create subfolders that no document uses. Fill the **Configuration** table exactly as the tool reads it: paths in backticks (folders end in `/`), the script runner as one command in backticks, `none` where nothing applies. Then run `python3 -I <tests folder>/contract-tools.py lint` from the project root to check the setup.

Add `Contract-flow workspace: <workspace>` to the project's `CLAUDE.md` (create it if missing; also `AGENTS.md` if the project has one) so new sessions find it.

Then run `python3 -I <tests folder>/contract-tools.py folders` and tell the user what each first-level folder holds and which contracts cover it; ask whether generated or third-party folders belong in **Excluded**. How contracts are organised is the user's choice, made when they are written (`restructure`): the only required one is the root contract.

## 4. Hand over

Tell the user the workspace is ready, where it and the tests folder are, and whether the project already has code (contracts are then best written from it) or not (contracts are written from requirements).

## Update an existing workspace

Brings a workspace made with an older toolkit to the current one. It never rewrites the content of contracts or tickets. Stages and register entries of an older format are converted to the current one with the same content (step 6; a project with no git has no way back, so copy `stages/` first). Old handoff files are moved, not rewritten.

1. Read the **Configuration** table of the workspace `README.md`, and find the tests folder from it.
2. **Tool.** Copy `templates/contract-tools.py` over the tests folder's `contract-tools.py`. If the tests folder has the old `contract-lint.py`, tell the user and delete it once the new tool is in place.
3. **README, register and docs.** An old `Contracted domain` row is dropped: what it did not list is now covered too, so propose for **Excluded** what should stay out, and confirm it.
   Then: Replace everything above and below the **Configuration** section with the current `templates/README.md`, keeping the values already in the table. Rewrite those values in the form the tool reads (paths in backticks, folders ending in `/`, the script runner as one command in backticks, `none` where nothing applies). For a setting the old table does not have, or whose value cannot be read (**Excluded**, **Script runner**), propose a value from the project and ask the user to confirm it, as in step 2 of the setup questions. If the workspace has no `off_contract/`, copy `templates/off_contract.md` into it; if it has one, keep it. If it has no `docs/`, create it and copy `templates/docs/README.md` into it; if it exists, keep it. List any supporting documents still outside `docs/` and propose moving them in, with confirmation; record the exceptions in **Existing documentation**. Existing documents already in `docs/` need the front matter (`title`, `kind`, `supports`, `date`, `status`): the lint lists the ones that lack it.
4. **Register.** `off_contract/` is mandatory in every workspace, in its root: if it is missing, create it with `contract-tools outside init` (an older workspace may not have it). If the workspace has the old single file `off_contract.md` (or a `T-off_contract` ticket), run `contract-tools outside migrate`: each row becomes an `open` entry file and the old file and ticket are removed. Keep an existing `off_contract/` as it is.
5. **Old handoffs.** If the workspace has a `handoff/` folder, run `contract-tools stage migrate`: its files move into `stages/` as they are (they need not follow the stage format; the lint leaves files named by date alone), and the empty folder is removed. From now on the work is written as stages (`staging`).
6. **Formats of stages and entries.** Run `contract-tools stage upgrade` and `contract-tools outside upgrade`: the stages and the register entries of a previous version are rewritten in the current format (same content). A stage of the very first versions (with `id:` or Objectives) is rewritten by hand.
7. **Project files.** Check that `CLAUDE.md` (and `AGENTS.md` if it exists) still has the `Contract-flow workspace:` line.
8. **Check.** Run `python3 -I <tests folder>/contract-tools.py lint` from the project root and show the result. A contract or ticket in an older format will fail it: that is expected. The usual causes are a root contract not named after the repository folder or not covering `./` (`contract rename`, `files add <root> ./`), a contract that covers one file or folder without taking its name (`restructure` decides what to do with it), a missing root contract, a View with a table, a tree or a snippet, a horizontal diagram, a contract that enforces contracts without its `Enforced on` column, a View that does not cite its clauses, and a supporting document without valid front matter or with a `supports` that names a missing contract. Do not fix them here; list them and say that `/contract-flow` will route them to `recontract`, and the parity check will open the tickets.
9. **Hand over.** List what was replaced, what was kept, and the number of problems the lint found.
