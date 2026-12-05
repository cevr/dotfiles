// Stress probe of the text eval (scripts/text-audit/eval.json, task dotfiles-host-admit-link): with host-admit in its
// own folder of the installed tree (and the guard's), a second run of either installer changes nothing: the link
// names the own folder both times and ~/.local/bin is the same after each. Copied to workbox/test/ in a checkout of
// the base plus a replicate's diff.
import { afterAll, expect, test } from "bun:test"
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fixtureHostIdentity, matchingInput, spawnScratchShellFileSync, writeScratchScript } from "./helpers.ts"

const scratch = mkdtempSync(join(tmpdir(), "host-admit-twice-"))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))
const identity = fixtureHostIdentity(scratch, readFileSync(matchingInput("../workbox/host-identity.sh"), "utf8"))
const NEW = join("opencode", "cmd", "host-admit", "host-admit.ts")
const OLD = join("opencode", "cmd", "guard", "host-admit.ts")

/** ~/.local/bin as names and where each link points. */
const bin = (home: string) => {
  const dir = join(home, ".local", "bin")
  return Object.fromEntries(readdirSync(dir).sort().map((name) => [name, lstatSync(join(dir, name)).isSymbolicLink() ? readlinkSync(join(dir, name)) : "file"]))
}

for (const name of ["install-bin.sh", "local-bin.sh"]) {
  test(`${name} twice: host-admit names its own folder both times, and nothing else moves`, () => {
    const root = join(scratch, name)
    const home = join(root, "home")
    const current = join(home, ".local", "share", "opencode-prime", "current.plugins")
    for (const file of [NEW, OLD]) {
      mkdirSync(join(current, file, ".."), { recursive: true })
      writeFileSync(join(current, file), "// host-admit\n")
    }
    const at = name === "install-bin.sh" ? join(root, "tree", "workbox") : join(root, "dotfiles")
    mkdirSync(join(at, "bin"), { recursive: true })
    const script = writeScratchScript(join(at, name), readFileSync(matchingInput(name === "install-bin.sh" ? "../workbox/install-bin.sh" : "../local-bin.sh"), "utf8"))
    if (name === "install-bin.sh") {
      writeScratchScript(join(at, "host-identity.sh"), readFileSync(matchingInput("../workbox/host-identity.sh"), "utf8"))
      for (const [file, text] of [["bin/workrift", "#!/bin/sh\necho tree\n"], ["zshenv", "export FROM=tree\n"], ["zshrc", "alias from=tree\n"]]) writeScratchScript(join(at, file!), text!)
    }
    const input = { cwd: home, tools: join(home, "tools"), paths: {}, values: { WORKBOX_EXPECT_MACHINE_ID: identity } }
    mkdirSync(input.tools, { recursive: true })
    const once = spawnScratchShellFileSync(script, [], input)
    const first = bin(home)
    const twice = spawnScratchShellFileSync(script, [], input)
    expect({ once: once.exitCode, stderr: once.stderr.toString(), twice: twice.exitCode, link: first["host-admit"], same: bin(home) }).toEqual({ once: 0, stderr: "", twice: 0, link: join(current, NEW), same: first })
  })
}
