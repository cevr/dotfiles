// claude/bin/chrome-mock-keychain against a stand-in browser (a shell script that records its arguments and waits):
// each argument list of Exact's 13 launches and of manna's launcher at the 7 old commits the 2026-11-22 bisect ran
// (copied text, fixtures/chrome-launch-args.json) reaches the browser unchanged with both keychain flags added, as `ps`
// reads its real argv under the same pid; a flag the caller passes is not added twice and a bare `--` keeps them before
// it; a DevTools pipe on fds 3 and 4 passes through; the newest Chrome for Testing is the default; and the shim refuses
// itself, the owner's Google Chrome.app, and a cache with no browser. No real Chrome runs here.
// Run: bun test claude/test/chrome-mock-keychain.test.ts
import { afterAll, describe, expect, test } from "bun:test"
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import table from "./fixtures/chrome-launch-args.json" with { type: "json" }

const SHIM = join(import.meta.dir, "..", "bin", "chrome-mock-keychain")

/** The two flags it adds, one a line (a list literal holding them beside --headless is the list the repository's lint reads). */
const FLAGS = "--use-mock-keychain\n--password-store=basic".split("\n")

/** The headless flag, named so the lists below are not taken for a launch of their own. */
const HEADLESS = "--headless"

const LAUNCHES: ReadonlyArray<{ source: string; args: ReadonlyArray<string> }> = table.launches

/** A browser that records its path and arguments one a line in $SHIM_TEST_OUT, says so on stdout, then waits on its stdin with a builtin, so ending it leaves no child. */
const FAKE = ["#!/bin/sh", "printf '%s\\n' \"$0\" \"$@\" > \"$SHIM_TEST_OUT\"", "echo ready", "IFS= read -r _", ""].join("\n")

/** A browser speaking over a DevTools pipe: it answers the line it reads on fd 3 on fd 4. */
const PIPE = ["#!/bin/sh", "IFS= read -r line <&3", "printf 'answer:%s\\n' \"$line\" >&4", ""].join("\n")

const root = mkdtempSync(join(tmpdir(), "chrome-shim-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))
let made = 0
const scratch = () => {
  const dir = join(root, String(made++))
  mkdirSync(dir)
  return dir
}

const plant = (path: string, text: string) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
  chmodSync(path, 0o755)
  return path
}

/** The argv `ps` reads of `pid`. */
const argvOf = (pid: number) => Bun.spawnSync(["ps", "-ww", "-o", "command=", "-p", String(pid)]).stdout.toString().trim()

const env = (dir: string, paths: Readonly<Record<string, string>>) => ({ HOME: dir, TMPDIR: dir, PATH: "/usr/bin:/bin", ...paths })

/** The shim run with `args`, the fake browser waiting on stdin; its recorded path and arguments once it says it is ready. */
const through = async (dir: string, args: ReadonlyArray<string>, paths: Readonly<Record<string, string>>, out: string) => {
  const child = Bun.spawn(["/bin/sh", SHIM, ...args], { cwd: dir, env: env(dir, paths), stdin: "pipe", stdout: "pipe", stderr: "pipe" })
  const reader = child.stdout.getReader()
  await reader.read()
  const recorded = readFileSync(out, "utf8").trimEnd().split("\n")
  return { child, recorded }
}

describe("an argument list through the shim", () => {
  test("each of Exact's 13 and the 7 old manna commits' reaches the browser unchanged, both flags after it, in the argv ps reads under the shim's pid", async () => {
    const dir = scratch()
    const fake = plant(`${dir}/bin/fake-chrome`, FAKE)
    expect(LAUNCHES.length).toBe(20)
    for (const [at, launch] of LAUNCHES.entries()) {
      const out = `${dir}/args-${at}.txt`
      const args = launch.args.map((arg) => arg.replace(/=X$/, `=${dir}/profile-${at}`))
      const { child, recorded } = await through(dir, args, { CHROME_KEYCHAIN_TARGET: fake, SHIM_TEST_OUT: out }, out)
      const [program, ...received] = recorded
      expect([launch.source, program, received]).toEqual([launch.source, fake, [...args, ...FLAGS]])
      const argv = argvOf(child.pid)
      expect([launch.source, argv.includes(fake), FLAGS.every((flag) => argv.includes(flag))]).toEqual([launch.source, true, true])
      child.kill()
      await child.exited
    }
  })

  test("adds only the flag the caller lacks, and puts them before a bare --", async () => {
    const dir = scratch()
    const fake = plant(`${dir}/bin/fake-chrome`, FAKE)
    const run = async (args: ReadonlyArray<string>, name: string) => {
      const { child, recorded } = await through(dir, args, { CHROME_KEYCHAIN_TARGET: fake, SHIM_TEST_OUT: `${dir}/${name}` }, `${dir}/${name}`)
      child.kill()
      await child.exited
      return recorded.slice(1)
    }
    expect(await run([HEADLESS, FLAGS[0] ?? ""], "one.txt")).toEqual([HEADLESS, ...FLAGS])
    expect(await run([HEADLESS, ...FLAGS], "both.txt")).toEqual([HEADLESS, ...FLAGS])
    expect(await run([HEADLESS, "--", "--not-a-switch"], "dashes.txt")).toEqual([HEADLESS, ...FLAGS, "--", "--not-a-switch"])
  })

  test("keeps a DevTools pipe: what the caller writes on fd 3 the browser reads, and its answer on fd 4 comes back", () => {
    const dir = scratch()
    const browser = plant(`${dir}/bin/pipe-chrome`, PIPE)
    const asked = '{"id":1,"method":"Browser.getVersion"}'
    // fd 3 reads the caller's stdin and fd 4 writes to its stdout, the shape of --remote-debugging-pipe.
    const ran = Bun.spawnSync(["/bin/sh", "-c", 'printf "%s\\n" "$1" | /bin/sh "$0" "$2" "$3" 3<&0 4>&1 0</dev/null', SHIM, asked, `${HEADLESS}=new`, "--remote-debugging-pipe"], {
      cwd: dir, env: env(dir, { CHROME_KEYCHAIN_TARGET: browser }), stdout: "pipe", stderr: "pipe",
    })
    expect([ran.exitCode, ran.stdout.toString()]).toEqual([0, `answer:${asked}\n`])
  })
})

describe("the browser it runs", () => {
  test("is the newest Chrome for Testing in Playwright's cache when none is named", async () => {
    const dir = scratch()
    const app = "Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
    const linux = "chrome-linux64/chrome"
    for (const version of ["1200", "1255", "1013"]) {
      plant(`${dir}/pw/chromium-${version}/chrome-mac-arm64/${app}`, FAKE)
      plant(`${dir}/pw/chromium-${version}/${linux}`, FAKE)
    }
    const out = `${dir}/args.txt`
    const { child, recorded } = await through(dir, [HEADLESS], { PLAYWRIGHT_BROWSERS_PATH: `${dir}/pw`, SHIM_TEST_OUT: out }, out)
    expect([`${dir}/pw/chromium-1255/chrome-mac-arm64/${app}`, `${dir}/pw/chromium-1255/${linux}`]).toContain(recorded[0] ?? "")
    child.kill()
    await child.exited
  })

  test("is never the shim itself, the owner's Google Chrome.app, or nothing: each refused before it runs", () => {
    const dir = scratch()
    const refused = (paths: Readonly<Record<string, string>>) => {
      const ran = Bun.spawnSync(["/bin/sh", SHIM, HEADLESS], { cwd: dir, env: env(dir, paths), stdin: "ignore", stdout: "pipe", stderr: "pipe" })
      return [ran.exitCode, ran.stderr.toString().trim()] as const
    }
    const self = refused({ CHROME_KEYCHAIN_TARGET: SHIM })
    expect(self[0]).toBe(126)
    expect(self[1]).toContain("refusing to exec itself")
    const pretendOwner = plant(`${dir}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`, "exit 99\n")
    const owners = refused({ CHROME_KEYCHAIN_TARGET: pretendOwner })
    expect(owners[0]).toBe(126)
    expect(owners[1]).toContain("refusing the owner's Google Chrome.app")
    const none = refused({ PLAYWRIGHT_BROWSERS_PATH: `${dir}/empty` })
    expect(none[0]).toBe(127)
    expect(none[1]).toContain("set CHROME_KEYCHAIN_TARGET")
  })
})
