# shellcheck shell=bash disable=SC2034
# Shared by provision.sh, check.sh and carry.sh. Sourced, not run.
hb_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
hb_dotfiles=$(cd "$hb_dir/../.." && pwd -P)

HB_USER=${HB_USER:-exedev}
HB_UID=${HB_UID:-1000}
HB_HOME=/home/$HB_USER
# The OS hostname: never the old box's bite-cristian, which stays up beside it (README).
hb_hostname=bite-cristian-hel
# The Rex server's own tailnet node: rex-<short name> (README, Access).
hb_rex_node=rex-${hb_hostname##*-}
# The box's Tailscale name until the cutover; then bite-cristian.
HB_TS_NAME=${HB_TS_NAME:-bite-cristian-hel}
# Every btrfs mount; user_subvol_rm_allowed lets the work tool delete a workspace as exedev.
hb_btrfs_opts=noatime,compress=zstd:3,discard=async,user_subvol_rm_allowed

say() { printf '==> %s\n' "$*"; }
die() { printf '%s: %s\n' "${0##*/}" "$*" >&2; exit 1; }
need() { local c; for c; do command -v "$c" >/dev/null 2>&1 || die "missing command: $c"; done; }
