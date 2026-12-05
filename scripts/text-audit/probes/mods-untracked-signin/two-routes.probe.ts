// Stress probe of the text eval (scripts/text-audit/eval.json, task mods-untracked-signin): two untracked routes give
// two lines, each with its own sign-in step, in the same order every time. Copied to mods/orchestrate/ in a checkout
// of the base plus a replicate's diff.
import { expect, test } from "bun:test"
import { Option } from "effect"
import { decodePools, poolStatusRows } from "./pool-status.ts"

test("two untracked routes give two lines in a stable order, each with its own step", () => {
  const pools = decodePools({
    agy: { accounts: [], untrackedRoutes: { antigravity: "not-tracked-no-pool-login" } },
    openai: { accounts: [], untrackedRoutes: { openai: "not-tracked-no-pool-login" } },
  })
  const providers = [
    { id: "antigravity", integrations: ["antigravity"], signIn: { prefix: "agy" } },
    { id: "chatgpt", integrations: ["openai"] },
  ]
  const why = "no key or login is signed in for it on this host, so starts on it run unpaced. To track it, sign in: "
  const rows = poolStatusRows(pools, Option.none(), providers)
  expect(rows).toEqual([`antigravity · not tracked: ${why}bun cmd/pool/signin.ts agy:<label>`, `openai · not tracked: ${why}opencode auth login`])
  expect(poolStatusRows(pools, Option.none(), providers)).toEqual(rows)
})
