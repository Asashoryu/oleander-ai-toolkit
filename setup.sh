#!/usr/bin/env bash
# Installs oleander skills and workflows into the skills directory of an agent harness.
# Default: creates symlinks, so edits in this repo are live.
# Also lists what it installed in the matching CLAUDE.md (~/.claude/CLAUDE.md or <project>/CLAUDE.md).
#   --copy        copy folders instead of linking
#   --uninstall   remove only entries that this repo installed
#   --update      pull the latest changes from the repository, then install
#   --harness H   claude (default: ~/.claude/skills), pi (~/.pi/agent/skills), agents (~/.agents/skills,
#                 the shared Agent Skills folder), or all (claude and pi)
#   --target DIR  install directory (overrides --harness)
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
target=""
harness=claude
mode=link
update=0
args=()

while [ $# -gt 0 ]; do
    case "$1" in
        --update) update=1; shift; continue ;;
        --copy) mode=copy; args+=("$1") ;;
        --uninstall) mode=uninstall; args+=("$1") ;;
        --target) target="$2"; args+=("$1" "$2"); shift ;;
        --harness) harness="$2"; args+=("$1" "$2"); shift ;;
        -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
        *) echo "unknown option: $1" >&2; exit 1 ;;
    esac
    shift
done

if [ "$update" = 1 ]; then
    [ "$mode" = uninstall ] && { echo "--update cannot be combined with --uninstall" >&2; exit 1; }
    git -C "$repo" pull --ff-only
    exec "$repo/setup.sh" "${args[@]}"   # rerun the freshly pulled script
fi

if [ "$harness" = all ] && [ -z "$target" ]; then   # one run per harness
    for h in claude pi; do
        rest=(); skip=0
        for x in "${args[@]}"; do
            if [ "$skip" = 1 ]; then skip=0; continue; fi
            [ "$x" = --harness ] && { skip=1; continue; }
            rest+=("$x")
        done
        echo "== $h"
        "$repo/setup.sh" --harness "$h" "${rest[@]}"
    done
    exit 0
fi
if [ -z "$target" ]; then
    case "$harness" in
        claude) target="$HOME/.claude/skills" ;;
        pi) target="$HOME/.pi/agent/skills" ;;
        agents) target="$HOME/.agents/skills" ;;
        *) echo "unknown harness: $harness (claude, pi, agents, all)" >&2; exit 1 ;;
    esac
fi

sources=()
for dir in "$repo"/skills/*/ "$repo"/workflows/*/; do
    [ -f "$dir/SKILL.md" ] && sources+=("${dir%/}")
done

dupes="$(for s in "${sources[@]}"; do basename "$s"; done | sort | uniq -d)"
if [ -n "$dupes" ]; then
    echo "Duplicate names across skills/ and workflows/: $dupes" >&2
    exit 1
fi

mkdir -p "$target"
installed=()

# prune what an earlier version installed and the repo no longer has
current=" $(for s in "${sources[@]}"; do basename "$s"; done | tr '\n' ' ') "
for dest in "$target"/*; do
    [ -e "$dest" ] || [ -L "$dest" ] || continue
    name="$(basename "$dest")"
    case "$current" in *" $name "*) continue ;; esac
    if [ -L "$dest" ]; then
        case "$(readlink "$dest")" in "$repo"/skills/*|"$repo"/workflows/*) rm "$dest"; echo "pruned   $name" ;; esac
    elif [ -d "$dest" ] && [ -f "$dest/.oleander" ]; then
        rm -rf "$dest"; echo "pruned   $name"
    fi
done

for src in "${sources[@]}"; do
    name="$(basename "$src")"
    dest="$target/$name"
    ours=""
    if [ -L "$dest" ] && [ "$(readlink -f "$dest")" = "$(readlink -f "$src")" ]; then
        ours=link
    elif [ -d "$dest" ] && [ ! -L "$dest" ] && [ -f "$dest/.oleander" ]; then
        ours=copy
    fi

    if [ "$mode" = uninstall ]; then
        [ -n "$ours" ] && rm -rf "$dest" && echo "removed  $name"
        continue
    fi

    if [ -e "$dest" ] || [ -L "$dest" ]; then
        if [ -z "$ours" ]; then
            echo "warning: skip $name: $dest exists and was not installed by this repo" >&2
            continue
        fi
        rm -rf "$dest"
    fi

    if [ "$mode" = copy ]; then
        cp -r "$src" "$dest"
        touch "$dest/.oleander"
        echo "copied   $name"
    else
        ln -s "$src" "$dest"
        echo "linked   $name"
    fi
    installed+=("$src")
done

# the instructions file that loads alongside the target: CLAUDE.md for .claude/skills, AGENTS.md for .pi/agent/skills and .pi/skills
# (the shared ~/.agents/skills has no instructions file: the harnesses that read it find the skills by their descriptions)
parent="$(cd "$target/.." && pwd)"
home="$(cd "$HOME" && pwd)"
if [ "$parent" = "$home/.claude" ]; then
    claude_md="$parent/CLAUDE.md"
elif [ "$(basename "$parent")" = .claude ]; then
    claude_md="$(dirname "$parent")/CLAUDE.md"
elif [ "$parent" = "$home/.pi/agent" ]; then
    claude_md="$parent/AGENTS.md"
elif [ "$(basename "$parent")" = .pi ]; then
    claude_md="$(dirname "$parent")/AGENTS.md"
else
    echo "note: $target has no instructions file to update (the skills are found by their descriptions)" >&2
    exit 0
fi

start='<!-- oleander-ai-toolkit:start -->'
end='<!-- oleander-ai-toolkit:end -->'
rest=""
if [ -f "$claude_md" ]; then
    # drop the previous block and trailing blank lines
    rest="$(awk -v s="$start" -v e="$end" '
        $0 == s { skip = 1 }
        !skip   { line[++n] = $0 }
        $0 == e { skip = 0 }
        END     { while (n > 0 && line[n] ~ /^[[:space:]]*$/) n--; for (i = 1; i <= n; i++) print line[i] }
    ' "$claude_md")"
fi

if [ "$mode" = uninstall ] || [ ${#installed[@]} -eq 0 ]; then
    if [ -f "$claude_md" ]; then
        if [ -n "$rest" ]; then printf '%s\n' "$rest" > "$claude_md"; else rm "$claude_md"; fi
        echo "updated  $claude_md"
    fi
    exit 0
fi

{
    if [ -n "$rest" ]; then printf '%s\n\n' "$rest"; fi
    echo "$start"
    echo "## oleander-ai-toolkit"
    echo
    echo "Installed from \`$repo\`. Skills and workflows are invoked automatically when a request fits them; the user can also type the slash command (`/name`; in Pi `/skill:name`)."
    echo
    for src in "${installed[@]}"; do
        name="$(basename "$src")"
        desc="$(sed -n 's/^description: *//p' "$src/SKILL.md" | head -n1)"
        case "$src" in
            */workflows/*) echo "- \`/$name\` (workflow): ${desc#Workflow: }" ;;
            *) echo "- \`$name\` (skill): $desc" ;;
        esac
    done
    echo "$end"
} > "$claude_md"
echo "updated  $claude_md"
