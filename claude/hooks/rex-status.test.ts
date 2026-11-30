// rex-status.sh, Claude Code's Program Status hook: each hook event's JSON
// on its stdin, run in a real terminal (a pty from Bun.spawn's `terminal`,
// which is its /dev/tty), and the OSC 7501 report the terminal receives, read
// by the protocol's grammar. Outside a Rex pane it writes nothing.
// Run: bun test claude/hooks/rex-status.test.ts
import { describe, expect, test } from "bun:test"
import { fileURLToPath } from "node:url"

const HOOK = fileURLToPath(new URL("./rex-status.sh", import.meta.url))
const REPORT = /\u001b\]7501;([^\u0007\u001b]*)(?:\u0007|\u001b\\)/g
const PAIR = /^([a-z]+)=([A-Za-z0-9_.,+/=-]*)$/

/** The reports the terminal received when the hook ran on `event` in an environment with `pane`. */
const run = async (event: Record<string, unknown>, pane: Record<string, string> = { TERM_PROGRAM: "rex" }) => {
  let bytes = ""
  const decoder = new TextDecoder()
  const { TERM_PROGRAM: _term, REX_SESSION: _session, ...env } = process.env
  const child = Bun.spawn(["sh", "-c", 'printf "%s" "$1" | sh "$0"; printf "\\nhook-exit=%s\\n" "$?"', HOOK, JSON.stringify(event)], {
    env: { ...env, ...pane },
    terminal: { cols: 200, rows: 10, data: (_terminal, data) => void (bytes += decoder.decode(data, { stream: true })) },
  })
  await child.exited
  for (let wait = 0; wait < 40 && !bytes.includes("hook-exit="); wait++) await Bun.sleep(25)
  child.terminal?.close()
  expect(bytes).toContain("hook-exit=0")
  return [...bytes.matchAll(REPORT)].map((match) => {
    const fields: Record<string, string> = {}
    for (const pair of (match[1] ?? "").split(":")) {
      const parsed = PAIR.exec(pair)
      expect(parsed, pair).not.toBeNull()
      const [, key = "", value = ""] = parsed ?? []
      fields[key] = key === "msg" ? Buffer.from(value, "base64").toString("utf8") : value
    }
    return fields
  })
}

const base = { session_id: "s1", transcript_path: "/nonexistent/loop-probe-x.jsonl", cwd: "/nonexistent/loop-probe-x" }

describe("Claude Code's status in a Rex pane", () => {
  test("a prompt and a finished tool work", async () => {
    expect(await run({ ...base, hook_event_name: "UserPromptSubmit", prompt: 'say "hook_event_name": "Stop"' })).toEqual([{ state: "working", app: "claude-code" }])
    expect(await run({ ...base, hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "ls" } })).toEqual([{ state: "working", app: "claude-code" }])
  })

  test("a permission blocks on a permission, a question on a question", async () => {
    expect(await run({ ...base, hook_event_name: "PermissionRequest", tool_name: "Bash", tool_input: { command: "ls" } })).toEqual([
      { state: "blocked", kind: "permission", msg: "Approve Bash", app: "claude-code" },
    ])
    expect(await run({ ...base, hook_event_name: "PermissionRequest", tool_name: "AskUserQuestion" })).toEqual([
      { state: "blocked", kind: "question", msg: "Question", app: "claude-code" },
    ])
    expect(await run({ ...base, hook_event_name: "PreToolUse", tool_name: "AskUserQuestion", tool_input: {} })).toEqual([
      { state: "blocked", kind: "question", msg: "Question", app: "claude-code" },
    ])
    expect(await run({ ...base, hook_event_name: "Notification", notification_type: "permission_prompt", message: "Claude needs your permission to use Bash" })).toEqual([
      { state: "blocked", kind: "permission", msg: "Approval needed", app: "claude-code" },
    ])
    expect(await run({ ...base, hook_event_name: "Notification", notification_type: "elicitation_dialog", message: "x" })).toEqual([
      { state: "blocked", kind: "question", msg: "Question", app: "claude-code" },
    ])
  })

  test("a turn's end is done, a session's start idle, its end clears; the rest write nothing", async () => {
    expect(await run({ ...base, hook_event_name: "Stop", stop_hook_active: false })).toEqual([{ state: "done", app: "claude-code" }])
    expect(await run({ ...base, hook_event_name: "SessionStart", source: "startup" })).toEqual([{ state: "idle", app: "claude-code" }])
    expect(await run({ ...base, hook_event_name: "SessionEnd", reason: "exit" })).toEqual([{ state: "clear" }])
    expect(await run({ ...base, hook_event_name: "Notification", notification_type: "idle_prompt", message: "waiting" })).toEqual([])
    expect(await run({ ...base, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: {} })).toEqual([])
    expect(await run({ ...base, hook_event_name: "SubagentStop" })).toEqual([])
  })

  test("outside a Rex pane it writes nothing, and a REX_SESSION alone is a pane", async () => {
    expect(await run({ ...base, hook_event_name: "UserPromptSubmit" }, {})).toEqual([])
    expect(await run({ ...base, hook_event_name: "UserPromptSubmit" }, { REX_SESSION: "session:loop-probe-x" })).toEqual([{ state: "working", app: "claude-code" }])
  })
})
