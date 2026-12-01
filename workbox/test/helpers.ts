// Plain helpers for the workbox tests: read a checked-in file, write a fixture script, and run it in a
// fixture directory with only the environment the test names. A checked-in file is named relative to
// workbox/ ("../workbox/bin/workrift", "../zshenv"), as the tests have always named them.
import { spawn, spawnSync } from "bun"
import { existsSync, readdirSync, readFileSync, readlinkSync, realpathSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, relative, resolve } from "node:path"

const base = resolve(import.meta.dir, "..")
const repo = resolve(base, "..")

// Files

export const matchingInput = (_pattern: string, file = _pattern) => resolve(base, file)
export const readInputText = (pattern: string, file = pattern) => readFileSync(matchingInput(pattern, file), "utf8")
export const scratchInput = (file: string) => file
export const externalInput = (file: string) => file
export const readScratchFileSync = readFileSync
export const scratchExistsSync = existsSync
export const readScratchLinkSync = (file: string) => readlinkSync(file)
export const readScratchDirectorySync = (file: string, options?: { encoding?: "utf8"; recursive?: boolean }) =>
  readdirSync(file, { recursive: options?.recursive, encoding: "utf8" })

export const writeScratchScript = (file: string, program: string) => {
  writeFileSync(file, program)
  return file
}

// Programs

const systemPath = () => ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].filter((dir) => existsSync(dir)).join(":")

interface ProgramInputs {
  readonly cwd: string
  readonly tools: string | ReadonlyArray<string>
  readonly paths: Readonly<Record<string, string>>
  readonly values: Readonly<Record<string, string>>
  readonly pathLists?: Readonly<Record<string, string>>
  readonly systemTools?: boolean
}

const program = (interpreter: "/bin/sh" | "/usr/bin/perl", script: string, args: ReadonlyArray<string>, input: ProgramInputs) => {
  const tools = typeof input.tools === "string" ? [input.tools] : input.tools
  const path = [...tools, input.systemTools ? "/usr/bin:/bin:/usr/sbin:/sbin" : systemPath()].join(":")
  const lists = Object.fromEntries(Object.entries(input.pathLists ?? {}).map(([key, value]) => [key, value.split(":").filter(Boolean).join(":")]))
  return {
    argv: [interpreter, script, ...args],
    cwd: input.cwd,
    env: { HOME: input.cwd, TMPDIR: input.cwd, ...input.paths, ...input.values, ...lists, PATH: path },
  }
}

export const spawnScratchProgram = (script: string, args: ReadonlyArray<string>, input: ProgramInputs, stderr: Bun.BunFile) => {
  const { argv, ...options } = program("/bin/sh", script, args, input)
  return spawn(argv, { ...options, stdin: "ignore", stdout: "ignore", stderr, detached: true })
}

export const runScratchTool = (script: string, args: ReadonlyArray<string>, input: ProgramInputs) => {
  const { argv, ...options } = program("/usr/bin/perl", script, args, input)
  return spawnSync(argv, { ...options, stdin: "ignore", stdout: "pipe", stderr: "pipe" })
}

export const spawnScratchShellFileSync = (script: string, args: ReadonlyArray<string>, input: ProgramInputs) => {
  const { argv, ...options } = program("/bin/sh", script, args, input)
  return spawnSync(argv, { ...options, stdin: "ignore", stdout: "pipe", stderr: "pipe" })
}

export const spawnScratchShellFile = <const In extends "ignore" | "pipe" = "ignore">(
  script: string, args: ReadonlyArray<string>, input: ProgramInputs, stdin?: In,
) => {
  const { argv, ...options } = program("/bin/sh", script, args, input)
  return spawn(argv, { ...options, stdin, stdout: "pipe", stderr: "pipe" })
}

/** The local platform's machine ID, as the staged host-pin helper reads it. */
export const fixtureHostIdentity = (cwd: string, source: string) => {
  const script = writeScratchScript(join(cwd, ".fixture-host-id.sh"), `${source}\nworkbox_host_identity\n`)
  const ran = spawnScratchShellFileSync(script, [], { cwd, tools: [], paths: {}, values: {}, systemTools: true })
  const value = ran.stdout.toString().trim()
  if (!ran.success || !/^[0-9a-f]{32}$/.test(value) || value === "0".repeat(32)) throw new Error("the host pin fixture did not return a machine ID")
  return value
}

/** A checked-in shell script, copied into `cwd` and run there with `tools` first on PATH. */
export const spawnCheckoutShellSync = (
  cwd: string, entry: string, args: ReadonlyArray<string>, { tools, paths }: { readonly tools: string; readonly paths: Readonly<Record<string, string>> },
) => {
  const script = writeScratchScript(join(cwd, "fixture.sh"), readInputText(entry))
  const ran = spawnSync(["/bin/sh", script, ...args], {
    cwd, env: { ...paths, HOME: cwd, TMPDIR: cwd, PATH: `${tools}:/usr/bin:/bin` }, stdin: "ignore", stdout: "pipe", stderr: "pipe",
  })
  return { exitCode: ran.exitCode, stdout: ran.stdout, stderr: ran.stderr }
}

/** A generated zsh program, run with HOME at `home` (its .zshenv is the one the test wrote). */
export const spawnScratchZshSync = (cwd: string, home: string, text: string, values: Readonly<Record<string, string>>, noStartup = false) => {
  const script = writeScratchScript(join(cwd, "fixture.sh"), text)
  const ran = spawnSync(["zsh", ...(noStartup ? ["-f"] : []), script], {
    cwd, env: { ...values, PATH: "/usr/bin:/bin", HOME: home, TMPDIR: cwd }, stdin: "ignore", stdout: "pipe", stderr: "pipe",
  })
  return { stdout: ran.stdout.toString(), stderr: ran.stderr.toString() }
}

// Git

const QUIET_GIT = { "gc.auto": "0", "maintenance.auto": "false" }
const gitIdentity = /^(?:GIT_(?:AUTHOR|COMMITTER)_(?:NAME|EMAIL|DATE)|LANG|LC_[A-Z_]+)$/

/** Git in a fixture repository: no user or system config, and only the caller's identity and locale. */
export const spawnScratchGitSync = (cwd: string, args: ReadonlyArray<string>, env: Readonly<NodeJS.ProcessEnv> = {}, input = "") => {
  const identity = Object.entries(env).filter(([name, value]) => gitIdentity.test(name) && typeof value === "string")
  const ran = spawnSync(["git", ...args], {
    cwd,
    env: {
      ...Object.fromEntries(identity),
      PATH: systemPath(), HOME: cwd, XDG_CONFIG_HOME: cwd,
      GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_CEILING_DIRECTORIES: realpathSync(tmpdir()),
      GIT_TERMINAL_PROMPT: "0", GIT_ALLOW_PROTOCOL: "file",
      GIT_CONFIG_COUNT: "2", GIT_CONFIG_KEY_0: "gc.auto", GIT_CONFIG_VALUE_0: "0", GIT_CONFIG_KEY_1: "maintenance.auto", GIT_CONFIG_VALUE_1: "false",
    },
    stdin: input ? new TextEncoder().encode(input) : "ignore", stdout: "pipe", stderr: "pipe",
  })
  return { exitCode: ran.exitCode, stdout: ran.stdout, stderr: ran.stderr }
}

const git = (cwd: string, args: ReadonlyArray<string>, env: Readonly<NodeJS.ProcessEnv> = {}) => {
  const ran = spawnScratchGitSync(cwd, args, env)
  if (ran.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${ran.stderr.toString()}`)
}

const quiet = (cwd: string, env: Readonly<NodeJS.ProcessEnv> = {}) => {
  for (const [key, value] of Object.entries(QUIET_GIT)) git(cwd, ["config", key, value], env)
}

export const initScratchGit = (cwd: string, flags: ReadonlyArray<string>, env: Readonly<NodeJS.ProcessEnv> = {}) => {
  git(cwd, ["init", ...flags], env)
  quiet(cwd, env)
}

export const cloneScratchGit = (cwd: string, source: string, destination: string, remote: string) => {
  git(cwd, ["clone", "--quiet", "--origin", remote, source, destination])
  quiet(destination)
}

/** A checked-in file as it was at `revision`. */
export const checkoutBlob = (revision: string, entry: string) => {
  const ran = spawnSync(["git", "show", `${revision}:${relative(repo, matchingInput(entry))}`], { cwd: repo, stdout: "pipe", stderr: "pipe" })
  if (ran.exitCode !== 0) throw new Error(ran.stderr.toString())
  return ran.stdout.toString()
}

// Time

/** Emergency runner caps for a test, never a synchronization mechanism. */
const HANG_GUARDS = {
  "local-fixture": 30_000,
  "process-fixture": 60_000,
  "process-tree": 90_000,
  "installer": 120_000,
  "fork-session": 180_000,
  "generated-schedule": 240_000,
  "acceptance": 300_000,
  "long-fork-scenario": 400_000,
  "deep-scenario": 600_000,
  "isolated-seed-pair": 900_000,
  "isolated-seed-trio": 1_200_000,
  "sim-parity": 3_000_000,
  "skewed-clock-search": 4_200_000,
} as const

export const hangGuard = (kind: keyof typeof HANG_GUARDS): number => HANG_GUARDS[kind]

export const stamp = () => Date.now()

export const watchdog = (ms: number) => {
  const start = performance.now()
  const since = () => performance.now() - start
  return { expired: () => since() >= ms, remaining: () => Math.max(0, ms - since()) }
}
