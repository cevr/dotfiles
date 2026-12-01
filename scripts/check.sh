#!/bin/sh
# What gates dotfiles: its tracked bun tests that run on a Mac in seconds, the orchestrate role
# files against their generator, and the install scripts' syntax. Run: sh scripts/check.sh
#
# Left out, run by hand: workbox/test/workrift.test.ts and workrift-subvolume.test.ts (about 15
# minutes on the Mac; run them on the workbox when workbox/bin/workrift changes), and claude/mods
# (each mod needs its own install of the Claude Code testing kit).
set -eu
cd "$(dirname "$0")/.."

git ls-files '*.test.ts' |
  grep -v -e '^claude/mods/' -e '^workbox/test/workrift\.test\.ts$' -e '^workbox/test/workrift-subvolume\.test\.ts$' |
  sed 's#^#./#' | xargs bun test --parallel=4

bun skills/orchestrate/scripts/agents.ts --check
sh -n install.sh
sh -n local-bin.sh
if command -v shellcheck >/dev/null; then shellcheck install.sh; fi
echo "check: ok"
