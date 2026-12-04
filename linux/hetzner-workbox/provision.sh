#!/usr/bin/env bash
# Provisions the Hetzner workbox, as root, after installimage. Idempotent: each phase checks before
# it changes and runs alone by name. Secrets and addresses come from the environment, never the repo.
# Usage: sudo [VAR=...] provision.sh [phase...]   (default: every phase, in order)
#        provision.sh --list | --help              (prints the phases, does nothing)
# Environment:
#   TS_AUTHKEY                  tailscale: a one-off auth key, read from stdin by tailscale
#   HB_TS_NAME                  tailscale: the node name (default bite-cristian-hel)
#   HB_ROOT_SSH=no              firewall, sshd: close root's ssh on 22 (unit 9)
#   WORKBOX_EXPECT_MACHINE_ID   user, tools: this machine's /etc/machine-id, recorded apart
#                               (workbox/host-identity.sh refuses another machine)
# Phases:
#   host       hostname bite-cristian-hel (hostnamectl, and /etc/hosts' line for the old name)
#   packages   apt repos for Tailscale and MongoDB 8.0, then the package list (libasound2t64: Leaf's libasound.so.2)
#   mongo      mongod as the one-member replica set rs on loopback (Bite's README), initiated once
#   user       exedev uid 1000, zsh, sudo without a password, linger, the Mac key; once the home
#              holds the dotfiles (unit 5), the agent links (.agents, .claude, budget.json); bin.list's commands and install-node from this kit;
#              once OpenCode is installed, opencode.service enabled for boot (never started here)
#   mounts     the btrfs lines of /etc/fstab get the four mount options; each is remounted
#   snapshots  btrbk.conf, btrbk.timer hourly, a monthly btrfs scrub
#   firewall   firewall.nft as /etc/nftables.conf under the stock nftables.service
#   tailscale  tailscale up as HB_TS_NAME with TS_AUTHKEY
#   sshd       the stock sshd: keys only, port 2222 for exedev, 22 for root until HB_ROOT_SSH=no
#   rex        Rex from its own apt repository, exedev's server at boot, on its tailnet node rex-<short name>
#   upgrades   unattended security upgrades, no automatic reboot
#   sysctl     workbox's inotify limits; perf_event_paranoid 1 (perf for exedev);
#              apparmor_restrict_unprivileged_userns 0 (Ergo's namespace sandbox)
#   tools      workbox/system-tools.sh shells qemu go (Ergo's pinned tools; no pwsh, README); bun, agy and leaf at their pins
set -euo pipefail
# shellcheck source-path=SCRIPTDIR source=common.sh
. "$(dirname "$0")/common.sh"

phases=(host packages mongo user mounts snapshots firewall tailscale sshd rex upgrades sysctl tools)
# bubblewrap (bwrap) and clang: host programs Ergo's repository declares (its gate's sandbox tests).
packages="btrfs-progs btrbk mdadm nftables tailscale openssh-server cron unattended-upgrades zsh git gh
curl jq unzip rsync sqlite3 ripgrep build-essential htop gcc-aarch64-linux-gnu linux-tools-generic bubblewrap clang
docker.io docker-buildx docker-compose-v2 mongodb-org redis-server libasound2t64"
HB_ROOT_SSH=${HB_ROOT_SSH:-yes}

case ${1:-} in -h | --help | --list) sed -n '/^# Phases:/,/^set /s/^#  \{0,1\}//p' "$0"; exit 0 ;; esac
[[ $# -gt 0 ]] && phases=("$@")
[[ $(id -u) == 0 ]] || die "run as root"

apt_install() { NEEDRESTART_SUSPEND=1 DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 install -y -q "$@" >/dev/null; }
# Installs a file only when it differs; returns 1 when it was already there.
put() { # mode src dest
    if [[ -e $3 ]] && cmp -s "$2" "$3"; then return 1; fi
    install -D -m "$1" "$2" "$3"
    say "installed $3"
}
# put for text given as an argument.
put_text() { # mode dest text
    local f rc=0
    f=$(mktemp)
    printf '%s\n' "$3" > "$f"
    put "$1" "$f" "$2" || rc=1
    rm -f "$f"
    return $rc
}
as_user() { runuser -u "$HB_USER" -- env HOME="$HB_HOME" USER="$HB_USER" XDG_RUNTIME_DIR="/run/user/$HB_UID" \
    ${WORKBOX_EXPECT_MACHINE_ID:+WORKBOX_EXPECT_MACHINE_ID="$WORKBOX_EXPECT_MACHINE_ID"} \
    PATH="$HB_HOME/.local/bin:$HB_HOME/.bun/bin:/usr/local/bin:/usr/bin:/bin" "$@"; }

phase_host() {
    [[ $(hostname) == "$hb_hostname" ]] || { hostnamectl set-hostname "$hb_hostname"; say "hostname $hb_hostname"; }
    # The image's /etc/hosts names the install's hostname; rename that field only.
    if awk '{ for (i = 2; i <= NF; i++) if ($i == "bite-cristian") f = 1 } END { exit !f }' /etc/hosts; then
        sed -i -E 's/(\s)bite-cristian(\s|$)/\1'"$hb_hostname"'\2/g' /etc/hosts
        say "renamed bite-cristian in /etc/hosts"
    fi
}

phase_packages() {
    local codename missing
    codename=$(sed -n 's/^VERSION_CODENAME=//p' /etc/os-release)
    if [[ ! -e /usr/share/keyrings/tailscale-archive-keyring.gpg ]]; then
        curl -fsSL --retry 3 "https://pkgs.tailscale.com/stable/ubuntu/$codename.noarmor.gpg" -o /usr/share/keyrings/tailscale-archive-keyring.gpg
        curl -fsSL --retry 3 "https://pkgs.tailscale.com/stable/ubuntu/$codename.tailscale-keyring.list" -o /etc/apt/sources.list.d/tailscale.list
    fi
    if [[ ! -e /usr/share/keyrings/mongodb-server-8.0.gpg ]]; then
        curl -fsSL --retry 3 https://www.mongodb.org/static/pgp/server-8.0.asc | gpg --dearmor -o /usr/share/keyrings/mongodb-server-8.0.gpg
    fi
    # MongoDB 8.0 publishes no server for resolute (26.04) yet; noble's build depends only on libraries 26.04 has.
    put_text 0644 /etc/apt/sources.list.d/mongodb-org-8.0.list \
        'deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/8.0 multiverse' || true
    # perf: linux-tools-generic follows linux-image-generic to each new kernel; the running kernel's
    # own build is added in case the image booted one older than the newest.
    packages+=" linux-tools-$(uname -r)"
    # shellcheck disable=SC2086 # a word list
    missing=$(for p in $packages; do dpkg-query -W -f='${db:Status-Abbrev}' "$p" 2>/dev/null | grep -q '^ii' || echo "$p"; done)
    if [[ -n $missing ]]; then
        say "installing: ${missing//$'\n'/ }"
        apt-get -o Acquire::Retries=3 update -q >/dev/null
        # shellcheck disable=SC2086
        apt_install $missing
    else
        say "ok: packages"
    fi
    systemctl enable --now mongod.service redis-server.service >/dev/null 2>&1 || true
}

mongo_eval() { mongosh --quiet --eval "$1" 2>/dev/null; }
phase_mongo() {
    local conf=/etc/mongod.conf bind
    bind=$(sed -n 's/^  bindIp: *//p' "$conf")
    [[ $bind =~ ^((127\.[0-9.]+|localhost|::1)(,|$))+$ ]] || die "$conf binds $bind, not loopback alone"
    if ! grep -qx '  replSetName: rs' "$conf"; then
        grep -qx '#replication:' "$conf" || die "$conf has no #replication: line to replace"
        sed -i 's/^#replication:$/replication:\n  replSetName: rs/' "$conf"
        systemctl restart mongod.service
        say "mongod: replSetName rs"
    fi
    for _ in $(seq 30); do [[ $(mongo_eval 'db.runCommand({ ping: 1 }).ok') == 1 ]] && break; sleep 1; done
    [[ $(mongo_eval 'db.runCommand({ ping: 1 }).ok') == 1 ]] || die "mongod does not answer"
    if [[ $(mongo_eval 'try { rs.status().ok } catch (e) { e.codeName }') == 1 ]]; then say "ok: replica set rs"; return; fi
    mongo_eval "rs.initiate({ _id: 'rs', members: [{ _id: 0, host: '${bind%%,*}:27017' }] }).ok" | grep -qx 1 || die "rs.initiate failed"
    say "replica set rs initiated"
}

phase_user() {
    if id "$HB_USER" >/dev/null 2>&1; then
        [[ $(id -u "$HB_USER") == "$HB_UID" ]] || die "$HB_USER exists with uid $(id -u "$HB_USER"), not $HB_UID"
    else
        [[ -z $(getent passwd "$HB_UID") ]] || die "uid $HB_UID is taken"
        # The home is the @home subvolume, already mounted: no skeleton.
        useradd -u "$HB_UID" -U -d "$HB_HOME" -s /usr/bin/zsh "$HB_USER"
        say "user $HB_USER ($HB_UID)"
    fi
    [[ $(getent passwd "$HB_USER" | cut -d: -f7) == /usr/bin/zsh ]] || chsh -s /usr/bin/zsh "$HB_USER"
    local g
    for g in sudo adm docker; do getent group "$g" >/dev/null && usermod -a -G "$g" "$HB_USER"; done
    install -d -o "$HB_USER" -g "$HB_USER" -m 750 "$HB_HOME"
    install -d -o "$HB_USER" -g "$HB_USER" -m 755 /workspaces
    install -d -o "$HB_USER" -g "$HB_USER" -m 700 "$HB_HOME/.ssh"
    local keys=$HB_HOME/.ssh/authorized_keys
    touch "$keys"
    grep -qF "$(awk '{ print $2 }' "$hb_dir/authorized_keys")" "$keys" || cat "$hb_dir/authorized_keys" >> "$keys"
    chown "$HB_USER:$HB_USER" "$keys" && chmod 600 "$keys"
    put_text 0440 "/etc/sudoers.d/90-$HB_USER" "$HB_USER ALL=(ALL) NOPASSWD:ALL" || true
    visudo -cqf "/etc/sudoers.d/90-$HB_USER" || die "the sudoers line does not parse"
    loginctl enable-linger "$HB_USER"
    # The commands and shell files come from this kit's own tree (one commit, one state), copied
    # where exedev can read them; only bin.list's commands (README, Kept and dropped). install-bin.sh
    # and the fleet update read the list.
    put_text 0644 "$HB_HOME/.config/workbox/bin.list" $'install-node\ntrash\nworkrift' || true
    chown -R "$HB_USER:$HB_USER" "$HB_HOME/.config/workbox"
    local tree
    tree=$(mktemp -d)
    cp -R "$hb_dotfiles/workbox" "$tree/"
    chmod -R a+rX "$tree"
    as_user "$tree/workbox/install-bin.sh"
    rm -rf "$tree"
    local box=$HB_HOME/Developer/personal/dotfiles
    if [[ -d $box/skills ]]; then
        # The agent files link into the home's checkout, which agents edit. A path that is a file or
        # folder of its own is reported and left as it is.
        # shellcheck disable=SC2016 # $1 and $2 are the inner shell's
        as_user sh -c 'mkdir -p "$1/.agents" "$1/.claude" "$1/.config/orchestrate"
            set -- "$1" "$2" AGENTS.md .agents/AGENTS.md skills .agents/skills skills .claude/skills \
                AGENTS.md .claude/CLAUDE.md agents .claude/agents claude/settings.json .claude/settings.json \
                orchestrate/budget.json .config/orchestrate/budget.json
            home=$1 box=$2; shift 2
            while [ $# -ge 2 ]; do
                if [ -e "$home/$2" ] && [ ! -L "$home/$2" ]; then echo "user: ~/$2 is not a link; left as it is"
                else ln -sfn "$box/$1" "$home/$2"; fi
                shift 2
            done' sh "$HB_HOME" "$box"
    else
        say "user: no dotfiles checkout in the home yet; after unit 5's clone, rerun: provision.sh user"
    fi
    as_user "$HB_HOME/.local/bin/install-node"
    # OpenCode at boot: enabled, never started or restarted here (a running server keeps its sessions).
    if [[ ! -x $HB_HOME/.local/bin/opencode ]]; then say "ok: no OpenCode yet"; return; fi
    if put 0644 "$hb_dir/opencode.service" "$HB_HOME/.config/systemd/user/opencode.service"; then
        chown -R "$HB_USER:$HB_USER" "$HB_HOME/.config/systemd"
        as_user systemctl --user daemon-reload
    fi
    as_user systemctl --user is-enabled --quiet opencode.service || as_user systemctl --user enable --quiet opencode.service
    local status
    status=$(as_user "$HB_HOME/.local/bin/opencode" service status 2>/dev/null || true)
    if [[ -n $status && $status != stopped ]]; then
        say "ok: opencode.service enabled; the running service is left alone, the unit takes over at the next boot"
    else
        say "ok: opencode.service enabled; it starts the service at the next boot"
    fi
}

phase_mounts() {
    local fstab=/etc/fstab f mp
    f=$(mktemp)
    # Keep each btrfs line's subvol= and replace the rest of its options.
    awk -v o="$hb_btrfs_opts" 'BEGIN { OFS = "\t" }
        $3 == "btrfs" { n = split($4, a, ","); s = ""
            for (i = 1; i <= n; i++) if (a[i] ~ /^subvol(id)?=/) s = s a[i] ","
            $4 = s o }
        { print }' "$fstab" > "$f"
    if put 0644 "$f" "$fstab"; then
        systemctl daemon-reload
        awk '$3 == "btrfs" { print $2 }' "$fstab" | while read -r mp; do mount -o remount "$mp"; done
    else
        say "ok: btrfs mount options"
    fi
    rm -f "$f"
}

phase_snapshots() {
    install -d -m 755 /.snapshots
    put 0644 "$hb_dir/btrbk.conf" /etc/btrbk/btrbk.conf || true
    btrbk -c /etc/btrbk/btrbk.conf dryrun >/dev/null || die "btrbk.conf does not parse"
    put_text 0644 /etc/systemd/system/btrbk.timer.d/hourly.conf $'[Timer]\nOnCalendar=\nOnCalendar=hourly' && systemctl daemon-reload
    systemctl enable --now btrbk.timer >/dev/null 2>&1
    put_text 0644 /etc/cron.d/btrfs-scrub '0 4 1 * * root btrfs scrub start -Bd / >/dev/null' || true
    say "ok: btrbk hourly into /.snapshots"
}

phase_firewall() {
    local f
    f=$(mktemp)
    if [[ $HB_ROOT_SSH == no ]]; then grep -v 'dport 22 accept' "$hb_dir/firewall.nft" > "$f"; else cat "$hb_dir/firewall.nft" > "$f"; fi
    nft -c -f "$f" || die "firewall.nft does not parse"
    put 0755 "$f" /etc/nftables.conf || say "ok: /etc/nftables.conf"
    rm -f "$f"
    systemctl enable nftables.service >/dev/null 2>&1
    systemctl restart nftables.service
}

ts_running() { tailscale status --json 2>/dev/null | jq -e '.BackendState == "Running"' >/dev/null; }

phase_tailscale() {
    need tailscale jq
    systemctl enable --now tailscaled.service >/dev/null 2>&1
    if ts_running; then say "ok: Tailscale runs as $(tailscale status --json | jq -r .Self.HostName)"; return; fi
    [[ -n ${TS_AUTHKEY:-} ]] || die "Tailscale is not logged in: rerun with TS_AUTHKEY in the environment"
    # file:/dev/stdin: the key never reaches argv or a file.
    printf '%s' "$TS_AUTHKEY" | tailscale up --auth-key=file:/dev/stdin --hostname="$HB_TS_NAME" --ssh=false
    ts_running || die "tailscale up did not reach Running"
    say "Tailscale up as $HB_TS_NAME"
}

phase_sshd() {
    local conf
    conf="PasswordAuthentication no
KbdInteractiveAuthentication no
Port 2222"
    if [[ $HB_ROOT_SSH == no ]]; then
        conf+=$'\nPermitRootLogin no'
    else
        # Root on 22 only, until unit 9; this Match ends at the end of this file.
        conf+=$'\nPort 22\nPermitRootLogin prohibit-password\nMatch LocalPort 2222\n    PermitRootLogin no'
    fi
    if put_text 0644 /etc/ssh/sshd_config.d/10-workbox.conf "$conf"; then
        sshd -t || die "sshd_config does not parse"
        # Ubuntu's sshd is socket-activated: the generator makes the ports into ssh.socket.
        systemctl daemon-reload
        if systemctl is-enabled --quiet ssh.socket 2>/dev/null; then systemctl restart ssh.socket; else systemctl restart ssh.service; fi
    else
        say "ok: sshd on 2222"
    fi
}

phase_rex() {
    if [[ ! -e /etc/apt/sources.list.d/rex.sources ]]; then
        local f
        f=$(mktemp)
        # The official script adds Rex's repository and pins rex above Ubuntu's unrelated rex package.
        curl -fsSL --retry 3 https://pkgs.superlogical.com/rex/install.sh -o "$f"
        sh "$f"
        rm -f "$f"
    fi
    # Rex's own tailnet node (README, Access): a user drop-in, so every start of the server joins it.
    local dropin=$HB_HOME/.config/systemd/user/rex.service.d/tailnet.conf
    if put_text 0644 "$dropin" "[Service]
ExecStart=
ExecStart=/usr/bin/rex server run --log-format text --tailscale --tailscale-hostname $hb_rex_node"; then
        chown -R "$HB_USER:$HB_USER" "$HB_HOME/.config/systemd"
        as_user systemctl --user daemon-reload
    fi
    if as_user rex server status >/dev/null 2>&1; then
        # Never restarted here: the sessions live in the server.
        pgrep -u "$HB_USER" -f -- "--tailscale-hostname $hb_rex_node" >/dev/null ||
            say "rex: the running server lacks --tailscale-hostname $hb_rex_node; the drop-in takes effect at the next Rex start"
        say "ok: Rex server runs"
        return
    fi
    as_user rex server install
}

phase_upgrades() {
    dpkg-query -W unattended-upgrades >/dev/null 2>&1 || apt_install unattended-upgrades
    # Security updates daily; no automatic reboot (Ubuntu's default), the runs choose when.
    put_text 0644 /etc/apt/apt.conf.d/20auto-upgrades 'APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";' || say "ok: unattended upgrades"
}

phase_sysctl() {
    local conf=/etc/sysctl.d/90-inotify.conf perf=/etc/sysctl.d/90-perf.conf userns=/etc/sysctl.d/90-userns.conf
    put 0644 "$hb_dotfiles/workbox/systemd/sysctl.d/90-inotify.conf" "$conf" || say "ok: $conf"
    # perf stat as a normal user: Ergo's verification counts instructions (README).
    put_text 0644 "$perf" 'kernel.perf_event_paranoid = 1' || say "ok: $perf"
    # Ergo's test sandbox is an unprivileged user+mount namespace, which Ubuntu's AppArmor default denies.
    put_text 0644 "$userns" 'kernel.apparmor_restrict_unprivileged_userns = 0' || say "ok: $userns"
    sysctl -q -p "$conf"
    sysctl -q -p "$perf"
    sysctl -q -p "$userns"
}

phase_tools() {
    "$hb_dotfiles/workbox/system-tools.sh" shells qemu go
    # shellcheck source-path=SCRIPTDIR source=../../workbox/pins.conf
    . "$hb_dotfiles/workbox/pins.conf"
    [[ $(dpkg --print-architecture) == amd64 ]] || die "bun, agy and leaf are pinned for amd64 only"
    tools_bun
    tools_agy
    tools_leaf
}

# bun for exedev at workbox/pins.conf's pin, where bun.sh's installer would put it.
tools_bun() {
    local bun=$HB_HOME/.bun/bin/bun d
    if [[ -x $bun && $("$bun" --version) == "$BUN_VERSION" ]]; then say "ok: bun $BUN_VERSION"; return; fi
    d=$(mktemp -d)
    curl -fsSL --retry 3 "https://github.com/oven-sh/bun/releases/download/bun-v$BUN_VERSION/bun-linux-x64.zip" -o "$d/bun.zip"
    printf '%s  %s\n' "$BUN_SHA256" "$d/bun.zip" | sha256sum -c --quiet || die "bun's zip does not match BUN_SHA256"
    unzip -q "$d/bun.zip" -d "$d"
    install -D -m 755 "$d/bun-linux-x64/bun" "$bun"
    ln -sfn bun "$HB_HOME/.bun/bin/bunx"
    chown -R "$HB_USER:$HB_USER" "$HB_HOME/.bun"
    rm -rf "$d"
    say "installed bun $BUN_VERSION"
}

# Antigravity's CLI for exedev at ~/.local/bin/agy, where Google's installer puts it, without its
# PATH line. agy updates itself, so a version at the pin or newer (sort -V) is left alone.
tools_agy() {
    local agy=$HB_HOME/.local/bin/agy want=${AGY_VERSION%%-*} have d
    have=$(as_user "$agy" --version 2>/dev/null | grep -oE '[0-9]+(\.[0-9]+)+' | head -n 1 || true)
    if [[ -n $have && $(printf '%s\n%s\n' "$want" "$have" | sort -V | head -n 1) == "$want" ]]; then
        say "ok: agy $have (pin $want)"
        return
    fi
    d=$(mktemp -d)
    curl -fsSL --retry 3 "https://storage.googleapis.com/antigravity-public/antigravity-cli/$AGY_VERSION/linux-x64/cli_linux_x64.tar.gz" -o "$d/agy.tar.gz"
    printf '%s  %s\n' "$AGY_SHA512" "$d/agy.tar.gz" | sha512sum -c --quiet || die "agy's tarball does not match AGY_SHA512"
    tar -xzf "$d/agy.tar.gz" -C "$d" antigravity
    install -D -o "$HB_USER" -g "$HB_USER" -m 755 "$d/antigravity" "$agy"
    rm -rf "$d"
    say "installed agy $want"
}

# Leaf for exedev at ~/.local/bin/leaf, at the pin exactly (mods/leaf accepts only 0.18.x). Its
# libasound.so.2 comes from the packages phase (libasound2t64).
tools_leaf() {
    local leaf=$HB_HOME/.local/bin/leaf d
    if [[ $(as_user "$leaf" version 2>/dev/null) == "leaf $LEAF_VERSION" ]]; then say "ok: leaf $LEAF_VERSION"; return; fi
    d=$(mktemp -d)
    curl -fsSL --retry 3 "https://github.com/DeepanshuMishraa/leaf/releases/download/v$LEAF_VERSION/leaf-x86_64-unknown-linux-gnu.tar.gz" -o "$d/leaf.tar.gz"
    printf '%s  %s\n' "$LEAF_SHA256" "$d/leaf.tar.gz" | sha256sum -c --quiet || die "leaf's tarball does not match LEAF_SHA256"
    tar -xzf "$d/leaf.tar.gz" -C "$d" leaf
    install -D -o "$HB_USER" -g "$HB_USER" -m 755 "$d/leaf" "$leaf"
    rm -rf "$d"
    say "installed leaf $LEAF_VERSION"
}

for p in "${phases[@]}"; do
    declare -F "phase_$p" >/dev/null || die "unknown phase: $p (provision.sh --list)"
done
for p in "${phases[@]}"; do
    say "phase $p"
    "phase_$p"
done
