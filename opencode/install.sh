#!/usr/bin/env bash
# Installs the oleander skills as opencode slash commands.
# opencode already loads the skills themselves from ~/.claude/skills
# (run setup.sh first); this script adds the /name commands and the
# instructions block in AGENTS.md.
# Default: creates symlinks, so edits in this repo are live.
#   --copy        copy command files instead of linking
#   --uninstall   remove only entries that this repo installed
#   --update      pull the latest changes from the repository, then install
#   --target DIR  opencode config directory (default: ~/.config/opencode)
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
target="$HOME/.config/opencode"
mode=link
update=0
args=()
marker='<!-- oleander-ai-toolkit -->'

while [ $# -gt 0 ]; do
    case "$1" in
        --update) update=1; shift; continue ;;
        --copy) mode=copy; args+=("$1") ;;
        --uninstall) mode=uninstall; args+=("$1") ;;
        --target) target="$2"; args+=("$1" "$2"); shift ;;
        -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
        *) echo "unknown option: $1" >&2; exit 1 ;;
    esac
    shift
done

if [ "$update" = 1 ]; then
    [ "$mode" = uninstall ] && { echo "--update cannot be combined with --uninstall" >&2; exit 1; }
    git -C "$repo" pull --ff-only
    exec "$repo/opencode/install.sh" "${args[@]}"
fi

sources=()
for dir in "$repo"/skills/*/ "$repo"/workflows/*/; do
    [ -f "$dir/SKILL.md" ] && sources+=("${dir%/}")
done

commands="$target/commands"
mkdir -p "$commands"
installed=()

# prune commands from an earlier version that the repo no longer has
current=" $(for s in "${sources[@]}"; do basename "$s"; done | tr '\n' ' ') "
for dest in "$commands"/*.md; do
    [ -e "$dest" ] || [ -L "$dest" ] || continue
    grep -qxF "$marker" "$dest" 2>/dev/null || continue
    name="$(basename "$dest" .md)"
    case "$current" in *" $name "*) continue ;; esac
    rm -f "$dest"; echo "pruned   $name"
done

for src in "${sources[@]}"; do
    name="$(basename "$src")"
    dest="$commands/$name.md"
    ours=0
    if [ -L "$dest" ]; then
        case "$(readlink "$dest")" in "$repo"/opencode/*) ours=1 ;; esac
    elif [ -f "$dest" ] && grep -qxF "$marker" "$dest"; then
        ours=1
    fi

    if [ "$mode" = uninstall ]; then
        [ "$ours" = 1 ] && rm -f "$dest" && echo "removed  $name"
        continue
    fi

    if [ -e "$dest" ] || [ -L "$dest" ]; then
        if [ "$ours" != 1 ]; then
            echo "warning: skip $name: $dest exists and was not installed by this repo" >&2
            continue
        fi
        rm -f "$dest"
    fi

    desc="$(sed -n 's/^description: *//p' "$src/SKILL.md" | head -n1)"
    desc="${desc#Workflow: }"
    desc="${desc^}"
    desc="${desc//\\/\\\\}"
    desc="${desc//\"/\\\"}"
    body="$repo/opencode/.generated/$name.md"
    mkdir -p "$repo/opencode/.generated"
    {
        echo "---"
        printf 'description: "%s"\n' "$desc"
        echo "---"
        echo
        echo "$marker"
        printf 'Load the skill named `%s` with the skill tool and follow it exactly.\n' "$name"
        echo
        printf 'What the user asked, if anything:\n\n$ARGUMENTS\n'
    } > "$body"

    if [ "$mode" = copy ]; then
        cp "$body" "$dest"
        echo "copied   $name"
    else
        ln -s "$body" "$dest"
        echo "linked   $name"
    fi
    installed+=("$src")
done

start='<!-- oleander-ai-toolkit:start -->'
end='<!-- oleander-ai-toolkit:end -->'
agents_md="$target/AGENTS.md"
rest=""
if [ -f "$agents_md" ]; then
    rest="$(awk -v s="$start" -v e="$end" '
        $0 == s { skip = 1 }
        !skip   { line[++n] = $0 }
        $0 == e { skip = 0 }
        END     { while (n > 0 && line[n] ~ /^[[:space:]]*$/) n--; for (i = 1; i <= n; i++) print line[i] }
    ' "$agents_md")"
fi

if [ "$mode" = uninstall ] || [ ${#installed[@]} -eq 0 ]; then
    if [ -f "$agents_md" ]; then
        if [ -n "$rest" ]; then printf '%s\n' "$rest" > "$agents_md"; else rm "$agents_md"; fi
        echo "updated  $agents_md"
    fi
    exit 0
fi

{
    if [ -n "$rest" ]; then printf '%s\n\n' "$rest"; fi
    echo "$start"
    echo "## oleander-ai-toolkit"
    echo
    echo "Installed from \`$repo\`. The skills are loaded from \`$HOME/.claude/skills\`; the slash commands live in \`$commands\`."
    echo
    for src in "${installed[@]}"; do
        name="$(basename "$src")"
        desc="$(sed -n 's/^description: *//p' "$src/SKILL.md" | head -n1)"
        case "$src" in
            */workflows/*) echo "- \`/$name\` (workflow): ${desc#Workflow: }" ;;
            *) echo "- \`/$name\` (skill): $desc" ;;
        esac
    done
    echo "$end"
} > "$agents_md"
echo "updated  $agents_md"
