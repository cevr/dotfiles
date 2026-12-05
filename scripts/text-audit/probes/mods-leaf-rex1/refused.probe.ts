// Stress probe of the text eval (scripts/text-audit/eval.json, task mods-leaf-rex1): on Rex 1.0 (REX_BLOCK, no
// REX_SESSION) a press whose split Rex refuses ends with Rex's own words (the press's notice is "Leaf did not open:
// <them>"), never as "no pane". Copied to mods/prime/opencode/ in a checkout of the base plus a replicate's diff.
import { expect } from "bun:test"
import { Effect, FileSystem, Option, Path, Result } from "effect"
import { hostServices } from "../../../sim/host-services.ts"
import { effectTest } from "../../../sim-tui/effect-test.ts"
import { hangGuard } from "../../../tests/hang-guard.ts"
import { LeafPane, live } from "./leaf-pane.ts"

const FAKE = "mods/rex/process/fake-rex.sh"

effectTest(
  "on Rex 1.0 a refused split leaves the press with Rex's words",
  Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const fake = (yield* Path.Path).resolve(FAKE)
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "leaf-pane-refused-" })
      yield* fs.writeFileString(`${dir}/log`, "")
      yield* fs.writeFileString(`${dir}/rex`, `#!/bin/sh\nFAKE_REX_LOG='${dir}/log' FAKE_REX_MODE='fail' exec '${fake}' "$@"\n`)
      yield* fs.chmod(`${dir}/rex`, 0o755)
      yield* fs.writeFileString(`${dir}/leaf`, "#!/bin/sh\nexit 0\n")
      yield* fs.chmod(`${dir}/leaf`, 0o755)
      const vars: Readonly<Record<string, string>> = { REX_BLOCK: "block:tui", REX_BIN_DIR: dir, PATH: dir }
      const ended = yield* Effect.gen(function* () {
        const pane = yield* LeafPane
        return Result.match(yield* Effect.result(pane.open(["open", "/w/a.md"], "/w")), {
          onSuccess: (made) => `opened ${made}`,
          onFailure: (failure) => (failure._tag === "OpenFailed" ? `OpenFailed: ${failure.message}` : failure._tag),
        })
      }).pipe(Effect.provide(live((name) => Option.fromNullishOr(vars[name]))))
      expect(ended).toStartWith("OpenFailed: ")
      expect(ended).toContain("no such session")
    }),
  ).pipe(Effect.provide(hostServices)),
  hangGuard("in-memory"),
)
