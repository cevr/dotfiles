#!/usr/bin/env bash
# Carries the session data from the old workbox's home to the new one (plan section 5), run on the
# old box as exedev with the Mac's agent forwarded (ssh -A bite-workbox). Pass 1 runs while
# everything works, from a read-only snapshot of the home; pass 2 at the cutover, with every writer
# stopped, sends what changed plus the logins, then compares the databases. Beyond the session data
# it carries only the paths a handoff list names (one per line, relative to <source>); a handoff
# names no login, since pass 1 sends it early.
#
# Usage: carry.sh [--dry-run] 1|2 <source> <target> [handoff-list]
#   e.g. carry.sh 1 /home/exedev exedev@bite-cristian-hel:/home/exedev ~/carry/handoffs.txt
#   --dry-run    print each path's size and the total; change nothing
#   CARRY_SSH    the ssh for a remote target (default: ssh -p 2222)
set -euo pipefail
dry=0
[[ ${1:-} == --dry-run ]] && { dry=1; shift; }
[[ $# -ge 3 && $1 =~ ^[12]$ ]] || { sed -n '9,12p' "$0" >&2; exit 2; }
pass=$1 src=${2%/} dst=${3%/} handoffs=${4:-}
ssh_cmd=${CARRY_SSH:-ssh -p 2222}
paths=".local/share/opencode .local/state/opencode .local/state/opencode-* .local/state/baton
.local/state/atlas .local/state/codex-bridge .local/state/transcript-archive .local/state/claude-usage*
.local/state/claude-behavior* .claude .claude.json .claude2 .codex .config/opencode/cli.json"
skip=(--exclude=/.codex/packages --exclude=/.codex/cache --exclude=/.local/state/opencode-daily --exclude=/.local/state/opencode-update)
if [[ $pass == 2 ]]; then
    # Live SQLite files and logins that rotate: at the cutover only.
    paths+=" .local/state/orchestrate .local/share/opencode-prime/pool-auth .ssh .config/gh .gitconfig .npmrc .docker/config.json"
else
    skip+=(--exclude=/.local/state/opencode-agy --exclude=/.local/state/opencode-pool)
fi

# The list, globs expanded in the source; a missing path is left out.
# shellcheck disable=SC2086 # globs on purpose
list=$(cd "$src" && shopt -s nullglob && for p in $paths; do [[ ! -e $p ]] || echo "$p"; done)
if [[ -n $handoffs ]]; then
    extra=$(sed -e 's/#.*//' -e 's/[[:space:]]*$//' -e "s#^$src/##" "$handoffs" | grep . || true)
    grep '^/' <<<"$extra" | sed 's/^/carry: outside the source, left out: /' >&2 || true
    list+=$'\n'$(grep -v '^/' <<<"$extra" || true)
fi
if ((dry)); then
    cd "$src"
    { grep . <<<"$list" | tr '\n' '\0' | xargs -0 du -sk
      for e in "${skip[@]#--exclude=/}"; do [[ ! -e $e ]] || du -sk "$e" | awk -F'\t' '{ print -$1 "\t" $2 " (left out)" }'; done
    } | awk -F'\t' '{ t += $1; printf "%10.1f MiB  %s\n", $1 / 1024, $2 } END { printf "%10.1f MiB  total\n", t / 1024 }'
    exit 0
fi

from=$src
if [[ $pass == 1 && $(stat -f -c %T "$src") == btrfs ]]; then
    # One instant for every database and its -wal; deleted after the pass.
    sudo -n btrfs subvolume snapshot -r "$src" "$src/.carry" >/dev/null
    trap 'sudo -n btrfs subvolume delete "$src/.carry" >/dev/null' EXIT
    from=$src/.carry
fi
dbs=$(cd "$src" && find .local/share/opencode .local/state .codex .claude .claude2 -type f \( -name '*.db' -o -name '*.sqlite' -o -name '*-wal' \) 2>/dev/null | sort)
if [[ $pass == 2 ]]; then
    busy=$(cd "$src" && grep . <<<"$dbs" | xargs -d '\n' fuser 2>/dev/null || true)
    [[ -z $busy ]] || { echo "carry: stop the writers first (opencode service stop; end Codex and Claude): $busy" >&2; exit 1; }
fi
grep . <<<"$list" | rsync -aHAX -r --inplace --no-whole-file --info=stats1 -e "$ssh_cmd" "${skip[@]}" --files-from=- "$from/" "$dst/"
[[ $pass == 2 ]] || exit 0

# Every database and -wal the same on both sides, and SQLite's own check on the target.
on_dst() { if [[ $dst == *:* ]]; then $ssh_cmd "${dst%%:*}" "$1"; else bash -c "$1"; fi; }
here=$(cd "$src" && xargs -d '\n' sha256sum <<<"$dbs")
there=$(on_dst "cd '${dst#*:}' && xargs -d '\n' sha256sum" <<<"$dbs")
[[ $here == "$there" ]] || { echo "carry: databases differ"; diff <(echo "$here") <(echo "$there"); exit 1; } >&2
grep -v -e '-wal$' <<<"$dbs" | on_dst "cd '${dst#*:}' && while read -r f; do printf '%s: ' \"\$f\"; sqlite3 -readonly \"\$f\" 'PRAGMA quick_check'; done"
echo "carry: $(grep -c . <<<"$dbs") database files equal on both sides"
