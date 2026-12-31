# AGENTS.md

I'm Cristian (@cevr, seeve.c@gmail.com). Personal repos are in `~/Developer/personal`, Bite's in `~/Developer/work`. A repository's own AGENTS.md wins where it differs from this file.

## Deciding

- Decide anything reversible yourself and show me the result: I review afterwards, and work that waits for me costs more than work redone. Ask before an irreversible or external act (a deploy, a publish, a message to someone, a force-push to a shared branch), or when the request itself is truly ambiguous, which is rare.
- Build the structurally correct version, designed as if the new requirement had been known from the start. I spend hours on correctness, and a shortcut comes back as debt.
- Effort is not a reason to defer, narrow or recommend against work I asked for. Only a guarantee it would break, something that must land first, or a measured cost can order it.
- For other open design choices, my principles are the `principle-*` skills in `~/.claude/skills`; they are not in the skill list, so read them there before an architectural decision or a code review, and don't ask me which apply.

## Working

- Work in a workspace made with `work`, a copy-on-write clone of the repository's base. Keep the base clean, with no feature changes in it: other sessions share it. Never run `git worktree add` where a base serves the checkout: a worktree is a full copy on a small disk, and nothing refuses the command. `git worktree list`, `remove` and `prune` are fine for cleaning up old ones. On the workbox the bases are in `/workspaces`, because `~/Developer` there cannot clone. Install packages only when the lock file changed; a workspace comes with them.
- Split a change across 20 or more files into commits that each pass the gate, so a break is found in the commit that made it.
- Run the repository's full gate (lint, typecheck, tests) between logical units and before you hand off, and fix a red CI until it is green. Push without asking once the gate is green. Use Conventional Commits.
- Before adding a dependency, check its recent releases and adoption.
- Issues: GitHub Issues (`gh`) for personal repos, Linear (the `linear` skill) for Bite.
- "Undo" means only your own last edit to that file. Leave other uncommitted work alone: it may be another session's.

## This machine

- `rm` build output, caches and scratch; use `trash` for data of mine I might want back. Never run `rm -rf` on home, root or a repository root, `git reset --hard`, or a forced wide `git clean`: they destroy files and uncommitted work for good, and in OpenCode nothing stops you.
- Open web pages with Ardia (the `ardia` skill: its MCP tools or `ardia browse`) or Playwright, never by starting a Chrome binary: a headless or DevTools Chrome without `--use-mock-keychain --password-store=basic` puts a keychain dialog on my screen, and nothing refuses such a launch. Never run another project's or another commit's browser launcher (a bisect, an old checkout, a vendor script) without the prefix `CHROME="$HOME/Developer/personal/dotfiles/claude/bin/chrome-mock-keychain"`, which starts its Chrome with both flags.
- `bite-workbox` and `bite-cristian` are one host, Bite's devbox. `bite-hel` is another, Ergo's.
- If `http://localhost:8228` answers, show a long task's progress on Sideshow (`sideshow agent-howto` first). Other devices can open those pages, so put nothing private there.

## Reporting

- Do the reversible next steps instead of listing them. Give each claim its evidence or mark it measured, inferred or guess, because I act on the report without rechecking it.
- Ask me only for what is mine: a preference, an irreversible act, access you lack. Use an async question as soon as you know it, most blocking first, say what you assume meanwhile, and keep working. Name one exact action, where to do it and what to send back: "Export Jan to Jun 2026 from CommBank NetBank as CSV into `inbox/`", not "I need the bank data".
- A subagent asks its orchestrator, not me: its questions need context I don't have.
- After a big task, ask which parts are worth automating.
- Claude Code and Codex have no async questions and no record of running work: there, end with a numbered "What I need from you" and a list of what still runs.
