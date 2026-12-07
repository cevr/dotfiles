# A run's own rules

A run may keep one rules file, `<run dir>/common.md`, that every worker reads after `protocol.md`. It holds what the orchestrate rules (the orchestrator agent's own and `protocol.md`) cannot know about this project, and nothing else:

- **Project facts.** The repo and its paths, the gate and test commands, tool flags, each worker's thread share, ports, lock files, services and how to start them, reviewers, the papercuts the run found (a hook that runs an install, a test that needs a flag).
- **Owner additions** the rules have no word on. One that outlives the run goes to `NORTH_STAR.md` → Owner rules, and the file links it.

It never restates the rules (a copy goes stale when they change) and never overrides them. When the run truly needs to work against a default, it writes one line:

```
Departs from <the rule, by its name>: <why this run needs it, with the evidence>
```

Each departure is offered upstream at close: the rules take it, or the line goes.

## When the skill changes

On OpenCode, the plugin's skill-moved note tells the root when the installed orchestrate dir is newer than the one the run saw (`<run dir>/skill-version`). Reconcile the rules file once: delete what the rules now cover, keep the project facts, and write each remaining departure in the form above. A running worker hears of the change only at its next round boundary, in one message.
