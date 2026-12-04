# Hetzner workbox

The kit for the Bite workbox on a Hetzner AX102: a minimal Ubuntu 26.04 box with Rex, Tailscale and a
btrfs with snapshots, onto which only the session data is carried so every session resumes. The plan
(2026-12-02) chose one mirror made by installimage, five subvolumes, the old box's identity (exedev
uid 1000, /home/exedev, /workspaces, ssh on 2222), and nothing else the old box grew. The hostname is
bite-cristian-hel: the old box keeps bite-cristian and stays up all month, and two live machines with
one hostname confuse the plugins' fleet config, mail and pool. Addresses are written <ipv4> and <ipv6>.

| File | What it does |
| --- | --- |
| installimage.conf | Rescue System: mdraid1 on both NVMe, ESP, /boot, 8 GiB swap, one btrfs with five subvolumes |
| provision.sh | as root on the box: idempotent phases, each runnable alone (--list) |
| opencode.service | exedev's OpenCode service at boot, enabled by the user phase once OpenCode is installed |
| btrbk.conf | local read-only snapshots: home hourly (24 h, 14 d), root daily (7 d) |
| firewall.nft | /etc/nftables.conf: only tailscale0, ICMP, Tailscale's UDP 41641 and root's 22 in |
| check.sh | from the Mac: the nine checks against the box |
| carry.sh | on the old box: the session data and the handoff paths, pass 1 and pass 2 |

## Layout

| Subvolume | Mount | Snapshots | Why |
| --- | --- | --- | --- |
| @root | / | daily, keep 7 | the system |
| @home | /home/exedev | hourly, keep 24 h and 14 d | the session data |
| @workspaces | /workspaces | never | bases and copy-on-write workspaces, rebuilt from git |
| @tmp | /tmp | never | builds write GiBs there; on disk, outside root's snapshots |
| @snapshots | /.snapshots | | btrbk's target, outside every snapshotted subvolume |

Every btrfs line mounts with noatime,compress=zstd:3,discard=async,user_subvol_rm_allowed (provision.sh mounts);
the top level (subvolid=5) is mounted nowhere. /boot, swap and the btrfs are mdraid1 and each disk has its own
ESP copy, so either disk boots alone; Hetzner swaps a dead disk, then mdadm --add three times. Monthly scrub.

## Use

    sudo provision.sh --list                           # the phases; does nothing
    sudo TS_AUTHKEY=... WORKBOX_EXPECT_MACHINE_ID=... provision.sh        # all, in order
    sudo HB_ROOT_SSH=no provision.sh firewall sshd     # unit 9: close 22, no root ssh
    HB_PUBLIC='<ipv4> <ipv6>' check.sh root@<ipv4>     # from the Mac; check.sh host 5 7 runs two

TS_AUTHKEY is a one-off key from the tailnet's admin console, read by tailscale from stdin.
WORKBOX_EXPECT_MACHINE_ID is the box's /etc/machine-id, recorded apart: workbox/host-identity.sh
refuses any other machine for the user and tools phases.

To update the box: copy the kit tree of one commit to it as root (git archive of dotfiles at that
commit, unpacked under /root) and run provision.sh from there, all phases or the changed ones. Every
file a phase installs comes from that tree, workbox/'s commands included (the user phase copies them
from it); the home's dotfiles checkout is only where the agent links point.

## Access

exedev's authorized_keys holds two keys, names only here:
- the Mac's key, from this kit's authorized_keys (user phase);
- the old workbox's exedev key, placed by hand so Ergo's run can drive verification here over the
  tailnet; temporary: it goes when the old box is cancelled (unit 10).

Rex over the tailnet: node rex-hel, owner only (Rex on the phone reaches rex-hel.<tailnet>.ts.net).
The rex phase's drop-in starts the server with --tailscale --tailscale-hostname rex-hel; a person
signs in once, as exedev: rex server tailscale login prints a link. Never store or paste that link.

## Rollback

For home; root is the same with @root, plus the set-default line.

    dev=$(findmnt -no SOURCE / | sed 's/\[.*//')                      # the mirror's btrfs device
    mkdir -m 700 /run/top && mount -o subvolid=5 "$dev" /run/top      # a root-only place, for a minute
    mv /run/top/@home /run/top/@home.bad
    btrfs subvolume snapshot /run/top/@snapshots/<home snapshot> /run/top/@home
    # root only: installimage made id 256 the default subvolume, so point the default at the new @root
    btrfs subvolume set-default "$(btrfs inspect-internal rootid /run/top/@root)" /run/top
    umount /run/top && reboot

/boot is outside @root: roll root back only to a snapshot with the same kernels, or run
update-grub after. A broken root is otherwise rebuilt from Rescue in 15 minutes (units 2 and 4).

## Carried, and not

carry.sh carries the session data: OpenCode's store and state (.local/share/opencode,
.local/state/opencode*), Claude Code (.claude, .claude.json, .claude2), Codex (.codex without
packages and cache), and at pass 2 only the live SQLite ledger, the pool logins, .ssh, gh, git,
npm and Docker logins. Pass 1 reads a read-only snapshot of the old home; pass 2 refuses while a
database is open, then compares every database's sha256 on both sides and runs PRAGMA quick_check.
Beyond that it carries only what the sessions' handoffs name: each live session writes what it
needs to restart (bundles under ~/carry, files outside git), and the root lists those paths, one
per line, in the handoff list. Everything else stays on the old box until it is cancelled.

## Kept and dropped

| Kept | Dropped |
| --- | --- |
| exedev uid 1000, sudo, linger, zsh; the agent links, install-node; bun, agy and leaf at workbox/pins.conf's pins, with libasound2t64 for leaf (bun is the OpenCode fork's; Bite's packageManager pins an older bun, so Bite runs on the newer one here) | layout.sh, btrfs raid1, the limited subvolumes and quotas, @runs |
| of workbox/bin, by ~/.config/workbox/bin.list: install-node, trash, workrift | the rest of workbox/bin (the old box's services, mosh, backups, slices, pressure) |
| Tailscale; the stock sshd on 2222 (22 for root until unit 9) | the second sshd, bite.slice, mosh |
| nftables firewall; unattended security upgrades, no reboot; inotify limits; perf (linux-tools-generic) with kernel.perf_event_paranoid=1, so Ergo's verification runs count instructions as exedev; kernel.apparmor_restrict_unprivileged_userns=0, since Ergo's test sandbox is an unprivileged user+mount namespace that Ubuntu's AppArmor default denies | every cgroup slice and memory floor we wrote; the pressure and free-space timers |
| btrbk local snapshots; monthly scrub | the Storage Box backup, the S3 and R2 timers, aws |
| Rex; Docker, MongoDB 8.0 (replica set rs), Redis; Go, qemu-user-binfmt (26.04 has no qemu-user-static), fish/ksh/mksh, bubblewrap and clang (host programs Ergo declares) | Syncthing, nginx, Sideshow, film-lab, t3code, teamclaude, executor |
| | PowerShell: add back when fork-checks run on this box (they run on the Mac; Microsoft's 26.04 repo needs its 2025 key pinned) |
| session data and handoff paths | repositories (fresh clones plus bundles), caches, /tmp/vperf2, bite.old |

Triggers to add one back: free space under 30% (one quota on /tmp), the first OOM kill of the
OpenCode server (one memory floor), unallocated under 10% (a balance).

A box provisioned before bin.list still has, in ~/.local/bin: apply-agent-settings, backup-state,
cleanup-mosh-servers, mosh-server, workbox-check, workbox-opencode-recover, workbox-port,
workbox-pressure, workbox-rift-storage, workbox-run. Remove those exact paths once.

## Units

| # | Unit | Done: the command whose output proves it |
| --- | --- | --- |
| 1 | Trim this kit | cat linux/hetzner-workbox/* \| wc -l under 600; shellcheck linux/hetzner-workbox/*.sh exits 0 |
| 2 | Rescue: installimage with installimage.conf (-K for root's key); pin the new host key; reboot | ssh root@<ipv4> 'grep -c "\[UU\]" /proc/mdstat; findmnt -t btrfs -no TARGET' prints 3 and the five mounts; VERSION_ID 26.04 |
| 3 | One-disk drill: mdadm --fail and --remove one disk's three members, reboot from each ESP (efibootmgr -n), re-add | after each reboot uptime answers and /proc/mdstat shows one member; at the end 4 x [UU] |
| 4 | provision.sh (Tailscale key from the owner); check 5 proves btrbk.conf's form | check.sh root@<ipv4> exits 0 |
| 5 | Tools and a fresh start, as below; then bun run daily once the logins are there; proves work new without the free-space figures and OpenCode without agentwork.slice | opencode --version names the old box's commits; the Ergo and Bite gates exit 0 |
| 6 | carry.sh pass 1; rehearsal without network (sudo unshare -n): opencode session list, one session opened read-only | the session count equals the old box's; PRAGMA quick_check ok |
| 7 | Each live session writes its handoff; work saved as refs and bundles under ~/carry; the root writes the handoff list | git bundle verify ok per repository; every handoff path exists |
| 8 | Cutover: writers stopped on the old box; carry.sh pass 2 with the handoff list; mongodump and restore; bundles fetched; workspaces remade; crontab wake lines; the old 2222 host key; the owner moves the Tailscale name and address; opencode service start | ssh bite-workbox 'hostname; nproc' prints bite-cristian-hel and 32 with no host-key warning; HB_SESSIONS=<n> check.sh ... 9 exits 0 |
| 9 | btrbk run; HB_ROOT_SSH=no provision.sh firewall sshd | ls /.snapshots shows home and root; nc -z -w3 <ipv4> 22 fails from the Mac |
| 10 | The owner cancels the old box (irreversible); workbox/bootstrap.sh and what only it used are deleted | tailscale status shows only the Hetzner workbox |

Units 2 to 7 are reversible: the disks start blank and nothing on the old box is deleted. Unit 8
backs out until the first prompt on the new box (swap the name back, start the old server).

## Unit 5, as it went

1. Full clones (not shallow) at the old box's paths: ~/Developer/personal/{dotfiles,mods,opencode,ergo,
   effect-oxlint} and ~/Developer/work/bite; then provision.sh user (links, bin.list, Node).
2. Four work bases, each a btrfs subvolume so a workspace is one snapshot: for dotfiles,
   effect-oxlint, bite and ergo, btrfs subvolume create /workspaces/<repo>, clone into it, work init.
3. Bite: bun install --frozen-lockfile in the base; its compile waits on the env file.
4. The two manual builds, in /workspaces/ergo at the commit the Ergo session names: go mod download in
   every go.mod folder (a clean cache fails S104); go build -o bin/ergo ./cmd/ergo; then the work tool,
   PATH=$PWD/bin:$PATH sh scripts/build-work.sh ~/.local/bin/work, and the ledger, bin/ergo build
   ./examples/orchestrate/cmd/orchestrate -o ~/.local/bin/orchestrate (its store is the Ergo session's: never create it).

OpenCode's first install (mods' README, "daily", has the detail):
1. bun install --frozen-lockfile in ~/Developer/personal/mods and in the fork clone ~/Developer/personal/opencode.
2. In mods: bun run daily -- --stage-only (tree, build, launcher, settings; no restart, no login request).
3. Each account signed in on the box, in mods: bun cmd/pool/signin.ts <label> for Claude, and
   bun cmd/pool/signin.ts agy:<label> for Antigravity (the tools phase installs agy). No Codex: no subscription.
4. In mods: bun run daily -- --skip-build proves the build; provision.sh user then enables opencode.service.
5. Set "model" in ~/.config/opencode/opencode.json (here anthropic/claude-fable-5-2) before the first
   session: a first install writes none, and a session without one falls to a free model.

Still missing before a run can move:
- Baton's database, the session data, Bite's env file, an ssh key for the Mac (pool peer reads).
- Logins, by name: pool-auth, Claude Code, porter, aws, sentry, linear; the mods fleet entry for
  bite-cristian-hel; Claude Code and Hunk by their own installers.
