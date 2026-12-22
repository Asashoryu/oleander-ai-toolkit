---
name: staging
description: Pass the work from one session to the next through stages, files in the workspace's stages folder. Closes the stage a session worked on (what was reached, what changed, why, what is left) and writes the stages that follow it, after asking the user what each must reach, and can hand a lean stage to a subagent. Stages going in parallel on one repository hold locks on the contracts they work on, so they do not clash. Use when the user stops the flow, when a stage's goals are reached, when the project is stable, or when the user wants to divide the work into stages.
---

# Staging

A **stage** is a piece of the work, one file in `<workspace>/stages/` (format in the workspace README, **Stages**): a summary, goals with how far each is, the steps taken, the contracts it holds locked, the sessions. It replaces the handoff: what one session passes on to the next. Several stages can go side by side, each in its own session or subagent, because each locks the contracts it works on.

Adapted from Matt Pocock's `handoff` skill, kept unchanged in [references/mattpocock-handoff.md](references/mattpocock-handoff.md): the same purpose (a fresh agent continues the work), written in the workspace and in a fixed form.

Rules:

- **Do not read the file, call the tool.** `contract-tools stage brief <name>` gives the short card; `stage did`, `stage progress`, `stage lock` write to it. Read the whole file (`stage show`) only when the card is not enough.
- **Lean.** A summary of a few lines, goals in outcome words, and steps written as they are done. If it grows, split it into related stages. Nothing is copied that a contract, ticket, register entry, commit or diff already says: it is named.
- **Steps describe, they do not prescribe.** A line per step, with what it gave. No plan to tick; the goals are the only part that says what to reach, and `stage progress` says in words how far each is.
- **The goals come from the user.** Never write a stage from guesses (see *Ask first*).
- **Locks are on contracts.** Take the contracts the work needs and no more: never one that covers much more than the work touches (it would stop other stages). Files and folders are locked with the contract that covers them.
- **Always dated, and honest about who did what.** Give each session a `--note` that names it (`"subagent: parser"`).
- **The goals reached end the session.** Close the stage and **recommend a new session (or a subagent) for each stage that follows**.

## Before starting

Find the workspace through the `Contract-flow workspace:` line in `CLAUDE.md`/`AGENTS.md`. If the line is missing, ask the user for the path. Never write a stage anywhere else. Run `contract-tools stage list` to see where the work stands.

## Ask first (the grilling)

Before writing a stage, interview the user about it. One question at a time, each with your own recommended answer, until nothing is left unclear:

1. **The summary and the goals.** Why does this stage exist? What is different when it is done? Each goal in outcome words.
2. **The ground.** Which contracts does it work on (the narrowest that holds the work)? Which files or folders (the tool turns them into the contracts that govern them)? Does it go with another stage (`--related`)?
3. **What no one has written down.** Why this path, what was tried: put it in the summary, and only that.
4. **The decisions.** Every choice the work depends on (which option, which limit, what is out), asked one at a time with your recommendation, until none is left open. Each is written as a decision of the stage.
5. **How it runs.** If the goals and the decisions are settled, propose that the stage runs **autonomous**: carried out in one pass, in a subagent or a new session, without asking the user, who is told once at the end (or when an alarm stops it). If something is still open, it stays interactive; do not make a stage autonomous to skip a question.

Stop when you could hand the stage to someone who was not here.

## Write a stage

`contract-tools stage new <name> --summary "one line" --description-file <file> --goal "..." (repeat) [--contract c --file f --related <stage>] [--decision "..." (repeat) --autonomous]`

An autonomous stage needs at least one `--decision` (if there is truly nothing to decide, say so in it). Decisions can be added later with `stage edit --decision "..." --why "..."`; `stage edit --autonomous` or `--interactive` changes how it runs.

- **The description is a handoff.** Write it in full sentences, as for someone who was not here: the context (what the project is, what led to this), what must be done and why, what is known and what is not, constraints, where to look. At least 200 characters; the tool refuses less. For a long text write it to a file and pass `--description-file` (or `-` for the standard input).

- The name is lowercase words with `-`. The order is the creation time; there are no numbers.
- **Check them together.** The command prints the stages that name the same contract; `contract-tools stage check` shows the locks held and which stages are independent and can go side by side. The stage begun second is refused while the first is building: tell the user and offer to wait, to split the ground, or to take a narrower contract.
- **Tell the user how to begin each one:** a new session, `/contract-flow`, then the stage's name; or hand it to a subagent (below).

## Hand a stage to a subagent

A lean stage with clear goals can be carried out by a subagent, which also logs the steps and results. Give it the stage name and this: run `contract-tools stage begin <name> --note "subagent: <what>"` (it takes the locks and prints the `CONTRACT_STAGE` to set when running contract-tools); read `stage brief <name>`; work towards the goals; after each step, `stage did <name> --detail "<what it did, why, what came out, which files>" --problem "<what had to be solved, in a line>" --action "<what was done, in a line>" --result "<what came out, in a line>"` (the three lines are your own summary of the description) and, when a goal moves, `stage progress <name> <n> "<how far it is>"`; at the end `stage end <name> --status complete|incomplete --summary "<what it did>"`, saying honestly whether the goals are reached. Stay on the stage's contracts; if it needs another, `stage lock <name> <contract>` (refused if another stage holds it). Stages that `stage check` shows as independent can go to subagents at the same time.

An autonomous stage is the natural one to hand to a subagent: `stage brief <name>` gives it the decisions and the rules (no questions, Mr. Wolf automatic, stop only on an alarm), so the user is not disturbed until the stage ends. On an alarm it ends the stage `incomplete` with the question as `--reason` and records the question in `off_contract`; do not guess a missing decision.

## Close the stage you worked on

1. **Register what was discussed.** Invoke `off-contract`, so every decision, requirement or idea of the session is in a contract or in `off_contract/`, never left to a stage or the conversation.
2. **Compare the goals with the steps.** `stage brief <name>` and, if needed, `stage changes <name>`. Write how far each goal is (`stage progress`: an `incomplete` stage cannot end while a goal has none) and say to the user whether the goals are reached; the status is theirs to confirm.
3. **End the session.** `contract-tools stage end <name> --status complete|incomplete|abandoned --summary "<what THIS session contributed>"` (`abandoned` needs `--reason "<why>"`). With `complete` the tool first checks what the stage changed, in proportion: nothing governed changed, nothing to verify; otherwise the lint problems about it, every verification of the contracts that govern the changed files and their open tickets. If anything fails it **refuses** and the stage stays `building`: fix it, or end it `incomplete` or `abandoned` (always allowed). The tool then writes the end time and the snapshot, and releases the locks.
4. **Say what is left.** An incomplete stage is resumed (`stage begin <name>`) or hands what is left to a new stage (`stage new <name2> --related <name>`), after asking.
5. Then run `contract-tools flow stop`.

**Changing a stage while it is worked:** `contract-tools stage edit <name> ... --why "<reason>"`. The tool warns, because the work running was asked something else, and writes the change as a step. Tell the user.

## While sessions go in parallel

Each keeps to the contracts it holds. A session that finds it needs something outside them takes it with `stage lock`; if it is refused, it stops and tells the user instead of carrying on.

## Rules

- A stage records goals and work, not decisions about the project: those are in a contract or in `off_contract/`.
- Quote a clause only with `contract-tools quote` (the lint checks it).
- Stages are written only with `contract-tools stage`; you write the prose. The lint checks their form.
- Redact secrets, credentials and personal data. Report the path of every file written.
- Older projects have handoff files, named by date: `contract-tools stage migrate` moves them from `handoff/` into `stages/`, as they are. Read them if useful; write all new work as stages.
