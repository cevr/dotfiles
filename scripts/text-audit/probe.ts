#!/usr/bin/env bun
// Runs the eval's probes (probes.json) for one task in a fresh checkout of `--at` plus an optional patch (a
// replicate's diff, a planted solution): each probe file is copied in, run with bun test, and its exit printed as
// "<task>\t<probe>\t<class>\t<exit>". The checkout is a scratch clone, removed after unless --keep. A mods task's
// setup links the fork's modules (OPENCODE_DEV: the fork's checkout) through an anchor in a scratch home.
// Usage: bun scripts/text-audit/probe.ts --task <id> --repo <path or URL> --at <rev> [--patch <file>] [--scratch <dir>] [--keep]
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

type Probe = { id: string; class: string; case: string; file: string; to: string };
type Task = { repo: string; setup?: string; probes: Probe[] };

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
};
const need = (name: string) => arg(name) ?? (console.error('probe: ' + name + ' is required'), process.exit(2));

let env: Record<string, string | undefined> = process.env;
const run = (argv: string[], cwd: string) => {
  const done = Bun.spawnSync(argv, { cwd, env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
  return { exit: done.exitCode ?? 1, output: done.stdout.toString() + done.stderr.toString() };
};
const must = (argv: string[], cwd: string) => {
  const done = run(argv, cwd);
  if (done.exit !== 0) throw new Error(argv.join(' ') + ' exited ' + done.exit + ':\n' + done.output);
  return done.output;
};

if (import.meta.main) {
  const id = need('--task');
  const here = import.meta.dir;
  const task = (JSON.parse(readFileSync(join(here, 'probes.json'), 'utf8')).tasks as Record<string, Task>)[id];
  if (!task) { console.error('probe: no task ' + id + ' in probes.json'); process.exit(2); }
  const repo = need('--repo');
  const patch = arg('--patch');
  const root = mkdtempSync(join(arg('--scratch') ?? tmpdir(), 'probe-' + id + '-'));
  const work = join(root, 'work');
  // A scratch home a setup may write to (mods' link-fork keeps its anchor there), never the caller's.
  mkdirSync(join(root, 'home'));
  env = { ...process.env, PROBE_HOME: join(root, 'home') };
  try {
    must(['git', 'clone', '-q', '--no-checkout', repo, work], root);
    const at = need('--at');
    const sha = run(['git', 'rev-parse', '--verify', '-q', at + '^{commit}'], work).exit === 0 ? at : 'origin/' + at;
    must(['git', 'checkout', '-q', '--detach', sha], work);
    if (patch) must(['git', 'apply', '--index', '--binary', resolve(patch)], work);
    if (task.setup) must(['/bin/sh', '-c', task.setup], work);
    for (const probe of task.probes) {
      mkdirSync(dirname(join(work, probe.to)), { recursive: true });
      copyFileSync(join(here, 'probes', probe.file), join(work, probe.to));
      const done = run(['bun', 'test', './' + probe.to], work);
      if (process.argv.includes('--verbose')) console.error(done.output);
      console.log([id, probe.id, probe.class, done.exit].join('\t'));
    }
  } finally {
    if (!process.argv.includes('--keep')) rmSync(root, { recursive: true, force: true });
  }
}
