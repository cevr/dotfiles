# Notes verification map

The maintained source for verifying what a Notes user can do. Read this index before driving the app, then use the matching feature file as the recipe.

## Baseline

- `bun run verify:seed $DIR` makes a scratch data dir with the notes `Quarterly plan` (body `Draft budget`) and `Grocery list`.
- `bun run verify:launch --root $DIR --port $PORT` serves Notes on `http://127.0.0.1:$PORT`. Never port 4173, the owner's own instance.
- `bun run verify:doctor --port $PORT` passes before the first drive.
- Each run starts its own session, `ardia browse open http://127.0.0.1:$PORT --session $RUN`, and ends it at cleanup with `ardia browse close --session $RUN`. Open first: without a tab of its own, `page` is the owner's active tab. Every step runs as `ardia browse repl --session $RUN '<code>'`; recipes below show only the code. A step whose URL leaves `http://127.0.0.1:$PORT` fails, since Ardia can't limit a session to one origin. `$EVIDENCE` is an absolute `mktemp -d` path. Notes plays no sound, so Ardia drives it.

## Proof and skip reporting

- Each journey records a video, `ardia browse record start $EVIDENCE/<feature>/<feature>.webm --session $RUN`, stopped after the last step with `ardia browse record stop --session $RUN`. Make `$EVIDENCE/<feature>/` first.
- Each step records the action, the URL after it (`page.url()`), and a snapshot with its screenshot, `ardia browse snapshot --full --session $RUN --with-screenshot <step>.png > <step>.aria.txt`, both in `$EVIDENCE/<feature>/`.
- A write is proved by a second view: reopen the note from the list.
- An unreachable entry point is reported with the command tried and the unmet precondition. It never counts as verified through another path.

## Entry contract

Each feature file has an H1, one paragraph of user-visible behavior, then exactly these H2s in order:

1. `Sub-features`: short ids, one line each.
2. `How to get to it (user POV)`: every entry point a user has.
3. `Driving it with Ardia`: starts with three lines, then labeled steps that pair a user action, the exact code and the observable result.
   - **Preconditions:** the state the steps need beyond the baseline.
   - **States:** which of default, focus-visible, open, loading, empty and error the steps exercise; mark the rest `n/a`.
   - **Regression:** the automated tests that cover the feature.
4. `Gotchas`: traps that waste or invalidate a run.

Name user paths, stable handles, commands and observable results. Keep source seams out.

## Features

- [Search notes](search.md): toolbar and keyboard search, title and body matches, the empty state, clearing.
