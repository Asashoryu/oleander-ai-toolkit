# oleander-ai-toolkit

Skills and workflows for Claude Code. Terms are defined in [CONTEXT.md](CONTEXT.md), authoring rules in [docs/conventions.md](docs/conventions.md).

| Name | Type | Purpose |
|---|---|---|
| `contract-flow` | workflow | Keeps code and contracts in 1:1 parity. Run with `/contract-flow`. |
| `reinit` | skill | Initialises contract-flow in a project, or enforces its new version on an existing one; configures the workspace. |
| `contractualize` | skill | Writes one detailed contract from listed sources (code, documents, contracts). |
| `restructure` | skill | Observes the quality of the contract graph against a purpose and changes its shape; calls `recontract` for any writing. |
| `recontract` | skill | Changes what contracts say; the only skill that rewrites them. |
| `parity-check` | skill | Runs the verifications, finds discrepancies and off-contract files, opens tickets and records the register. |
| `staging` | skill | Passes the work from session to session through stages (goal, operations done, sessions, changes, related stages): closes the current one and writes the next ones after asking the user, checking that stages going in parallel do not clash. |
| `off-contract` | skill | Keeps the `off_contract/` register (ideas, decisions, requirements, uncontracted files) complete: reads it, the conversation and the contracts, and adds or edits entries. Automatic from `contract-flow`, or on demand. |
| `mr-wolf` | skill | Resolves a ticket or implementation document. |
| `compress` | skill | Compresses a source, or a part of it, into atoms of information with the same meaning in fewer words, automatically and completely, and lists the noise it discarded. Output: a JSON file. |
| `summarize` | skill | Tells all the atoms of a `compress` report as one narration, with the places as references, rendered as an HTML page. |
| `stoplight` | skill | Reorganises the atoms of a `compress` report into a graph of facts, interpretations and suppositions, finds the gaps of the source and proposes completions.
| `stoplight-live` | skill | Live mode of `stoplight`: the agent is concise and everything it writes carries its type F, I or S, until the user says "esci". No report. |
| `contract-factory` | skill | Draws a contract-flow workspace as one HTML page of nested boxes: each contract opens to be read in full, with its children inside, and chips jump between the clauses bound by `covered-by`. |

**Requires** Matt Pocock's `mattpocock-skills:grilling` skill ([mattpocock/skills](https://github.com/mattpocock/skills)).

## Install

```bash
git clone https://github.com/asashoryu/oleander-ai-toolkit.git ~/oleander-ai-toolkit
~/oleander-ai-toolkit/setup.sh                                    # global: ~/.claude/skills (Claude Code)
~/oleander-ai-toolkit/setup.sh --harness pi                       # Pi: ~/.pi/agent/skills
~/oleander-ai-toolkit/setup.sh --target <project>/.claude/skills  # single project
```

On Windows run `powershell -ExecutionPolicy Bypass -File ~\oleander-ai-toolkit\setup.ps1`, with `-Harness`, `-Target`, `-Copy`, `-Update`, `-Uninstall`.

| Option | Effect |
|---|---|
| `--harness H` | `claude` (default), `pi`, `agents` (the shared `~/.agents/skills`), or `all` (claude and pi). See [docs/harness.md](docs/harness.md). |
| `--copy` | Copy instead of link. Use it for projects shared through git: links point to your local clone. |
| `--update` | `git pull`, then reinstall. |
| `--uninstall` | Remove only what the script installed. |

The script also lists what it installed in a marked block of the matching `CLAUDE.md` (`~/.claude/CLAUDE.md`, or `<project>/CLAUDE.md`), so Claude knows the workflows exist. The rest of the file is left untouched.

Update and uninstall need the same `--target` used to install. With links, don't move or delete the clone.

## opencode

opencode reads the skills from `~/.claude/skills` directly, so `setup.sh` is enough for them; the `/name` commands and the global instructions need one more step:

```bash
~/oleander-ai-toolkit/opencode/install.sh
```

It generates one command per skill and workflow in `~/.config/opencode/commands/` and updates `~/.config/opencode/AGENTS.md`. See [opencode/README.md](opencode/README.md) for options and the differences between the two agents.
