#!/usr/bin/env bash
# shellcheck disable=SC2015,SC2016 # a && ok || bad; scripts in single quotes run on the box
# The nine checks of the Hetzner workbox, from the Mac: one line each (ok, skip, FAIL), exit 1 on a
# FAIL. It changes nothing on the box but scratch files under ~/.check-* and /workspaces/.check-*.
# Usage: check.sh <host> [check...]   (checks 1 to 9; default all)
#   <host>        ssh arguments for root's commands, as one word: root@<ipv4> until unit 9,
#                 "-p 2222 exedev@bite-cristian" after (commands run through sudo -n)
# Environment:
#   HB_TS_NAME    the box's Tailscale name (default bite-cristian-hel)
#   HB_PUBLIC     check 6: its public addresses (<ipv4> <ipv6>); HB_PORT22=closed from unit 9
#   HB_SESSIONS   check 9: the old box's count, by the same opencode session list | grep -c .
set -uo pipefail
# shellcheck source-path=SCRIPTDIR source=common.sh
. "$(dirname "$0")/common.sh"

[[ $# -ge 1 && $1 != -* ]] || die "usage: check.sh <host> [check...]"
read -r -a host <<<"$1"
shift
checks=("$@")
[[ ${#checks[@]} -gt 0 ]] || checks=(1 2 3 4 5 6 7 8 9)
ts=$HB_TS_NAME
fails=0
ok() { printf 'ok %s: %s\n' "$n" "$*"; }
bad() { printf 'FAIL %s: %s\n' "$n" "$*"; fails=$((fails + 1)); }
skip() { printf 'skip %s: %s\n' "$n" "$*"; }
# A script on stdin, run on the box as root, or as exedev with its login PATH.
root() { ssh -o BatchMode=yes "${host[@]}" sudo -n bash -s; }
user() { ssh -o BatchMode=yes "${host[@]}" sudo -n -iu "$HB_USER" bash -s; }
user_ts() { ssh -o BatchMode=yes -p 2222 "$HB_USER@$ts" "$@"; }

check_1() {
    local out
    out=$(root <<<'grep -c "\[UU\]" /proc/mdstat; swapon --noheadings --show=NAME | grep -c .; systemctl --failed --plain --no-legend | grep -c .
sysctl -n kernel.perf_event_paranoid kernel.apparmor_restrict_unprivileged_userns')
    [[ $out == $'3\n1\n0\n1\n0' ]] && ok "3 arrays [UU], swap on, no failed unit; perf_event_paranoid 1, apparmor userns restriction 0" ||
        bad "[UU] arrays, swaps, failed units, perf_event_paranoid, apparmor_restrict_unprivileged_userns: ${out//$'\n'/ }"
}

mounts='u=$(findmnt -no UUID /)
for m in / "$home" /tmp /workspaces /.snapshots; do
    [ "$(findmnt -no FSTYPE,UUID --mountpoint "$m")" = "btrfs $u" ] || echo "$m is not on the one btrfs"
    o=,$(findmnt -no OPTIONS --mountpoint "$m"),
    for w in $(echo "$opts" | tr , " "); do
        case $o in *,"$w",*) ;; *) echo "$m lacks $w" ;; esac
    done
done
findmnt -rn -t btrfs -o TARGET,FSROOT | awk "\$2 == \"/\" { print \"top level mounted at \" \$1 }"'
check_2() {
    local out
    out=$(root <<<"home=$HB_HOME opts=$hb_btrfs_opts"$'\n'"$mounts")
    [[ -z $out ]] && ok "five subvolumes of one btrfs with $hb_btrfs_opts; top level unmounted" || bad "${out//$'\n'/; }"
}

rollback='set -e
c=/workspaces/.check-$$; mkdir "$c"
btrfs -q subvolume create "$c/v"; echo A > "$c/v/f"
btrfs -q subvolume snapshot -r "$c/v" "$c/s"; echo B > "$c/v/f"
btrfs -q subvolume delete "$c/v"; btrfs -q subvolume snapshot "$c/s" "$c/v"
grep -qx A "$c/v/f"
btrfs property set "$c/s" ro false; btrfs -q subvolume delete "$c/v" "$c/s"; rmdir "$c"'
check_3() {
    local out
    out=$(user <<<"$rollback" 2>&1) && ok "snapshot, delete and restore as $HB_USER" || bad "rollback as $HB_USER: $out"
}

clones='set -e
# The tools an Ergo run expects on PATH, and leaf for the TUI file links (it must start: libasound).
leaf version >/dev/null || { echo "leaf does not start"; exit 1; }
for t in bwrap clang go gcc perf zsh sqlite3 rsync bun; do command -v "$t" >/dev/null || { echo "no $t on PATH"; exit 1; }; done
c=/workspaces/.check-$$; h=$HOME/.check-$$; mkdir "$c"
trap "rm -rf $c $h /workspaces/.work/.check-$$" EXIT
head -c 1073741824 /dev/urandom > "$h"
cp --reflink=always "$h" "$c/a"; cp --reflink=always "$c/a" "$c/b"
# Three 1 GiB files on one extent: no line may hold 100 MiB of exclusive bytes.
sudo -n btrfs filesystem du -s --raw "$h" "$c" | awk "NR > 1 && \$2 > 104857600 { bad = 1 } END { exit bad }"
rm -f "$h"
if command -v work >/dev/null; then
    b=$c/base; git init -q "$b"; git -C "$b" -c user.name=check -c user.email=check@invalid commit -q --allow-empty -m check
    (cd "$b" && work init >/dev/null && work new check >/dev/null && work rm check >/dev/null)
    work forget-base "$b" >/dev/null
    echo work
fi
rm -rf "$c" "/workspaces/.work/.check-$$"'
check_4() {
    local out
    out=$(user <<<"$clones" 2>&1) || { bad "tools or reflinks: $out"; return; }
    [[ $out == *work* ]] && ok "Ergo's tools and leaf on PATH; reflinks share bytes; work new and work rm" || ok "Ergo's tools and leaf on PATH; reflinks share bytes (no work tool yet: unit 5)"
}

newest='s=$(ls -d /.snapshots/home.* 2>/dev/null | sort | tail -n 1)
[ -n "$s" ] || exit 1
t=$(btrfs subvolume show "$s" | sed -n "s/^[[:space:]]*Creation time:[[:space:]]*//p")
echo $(( $(date +%s) - $(date -d "$t" +%s) ))'
check_5() {
    local age
    age=$(root <<<"$newest") || { bad "no home snapshot in /.snapshots"; return; }
    ((age < 7200)) && ok "newest home snapshot is $((age / 60)) min old" || bad "newest home snapshot is $((age / 60)) min old"
}

# Whether this machine has a route to an address (the Mac may have no IPv6 one).
routed() {
    if command -v ip >/dev/null; then ip route get "$1" >/dev/null 2>&1; return; fi
    local fam=-inet
    [[ $1 == *:* ]] && fam=-inet6
    # macOS route exits 0 on "not in table"; a route names its interface.
    route -n get "$fam" "$1" 2>/dev/null | grep -q 'interface:'
}
check_6() {
    [[ -n ${HB_PUBLIC:-} ]] || { skip "set HB_PUBLIC to the box's public addresses"; return; }
    local a p want got before=$fails tried=0
    for a in $HB_PUBLIC; do
        routed "$a" || { skip "$a skipped: no route"; continue; }
        tried=1
        for p in 22 2222 80 8228 27017; do
            want=closed
            [[ $p == 22 && ${HB_PORT22:-open} == open ]] && want=open
            if nc -z -G 3 -w 3 "$a" "$p" >/dev/null 2>&1; then got=open; else got=closed; fi
            [[ $got == "$want" ]] || bad "$a port $p is $got, want $want"
        done
    done
    ((tried && fails == before)) && ok "public ports: 22 ${HB_PORT22:-open}, 2222 80 8228 27017 closed"
}

check_7() {
    user_ts true || { bad "ssh -p 2222 $HB_USER@$ts failed"; return; }
    ssh -o BatchMode=yes -p 2222 "root@$ts" true 2>/dev/null && { bad "root logs in on $ts:2222"; return; }
    ok "$HB_USER in and root refused on $ts:2222"
}

check_8() {
    user_ts rex server status >/dev/null 2>&1 || { bad "rex server status on the box"; return; }
    rex -S "ssh://$HB_USER@$ts:2222" ls >/dev/null 2>&1 || { bad "rex -S ssh://$HB_USER@$ts:2222 ls from the Mac"; return; }
    ok "Rex answers on the box and from the Mac"
}

check_9() {
    local count
    user_ts 'command -v opencode' >/dev/null 2>&1 || { skip "no opencode yet (unit 5)"; return; }
    user_ts 'test -r ~/.claude/skills/orchestrate/scripts/status.ts' || { bad "the orchestrate skill's status.ts does not resolve under ~/.claude/skills (provision.sh user)"; return; }
    user_ts 'opencode service status' >/dev/null 2>&1 || { bad "opencode service status"; return; }
    user_ts 'systemctl --user is-enabled --quiet opencode.service' || { bad "opencode.service is not enabled (provision.sh user)"; return; }
    count=$(user_ts 'opencode session list 2>/dev/null | grep -c .')
    if [[ -n ${HB_SESSIONS:-} && $count != "$HB_SESSIONS" ]]; then bad "$count sessions, the old box had $HB_SESSIONS"; return; fi
    local how=uncompared
    [[ -z ${HB_SESSIONS:-} ]] || how="as the old box"
    ok "opencode answers; $count session lines, $how"
}

for n in "${checks[@]}"; do
    declare -F "check_$n" >/dev/null || die "no check $n (1 to 9)"
    "check_$n"
done
((fails == 0))
