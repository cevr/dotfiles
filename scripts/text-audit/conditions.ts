#!/usr/bin/env bun
// Cuts the eval's condition commits (scripts/text-audit/eval.json "conditions" and "commits"): per task, a base'
// (the task's base plus its visible red test) and one sibling commit on it per condition, differing only in the
// text under test. It writes git objects and branches only (a scratch index; no checkout moves):
//   text-audit/eval/<repo>/<task>/base and text-audit/eval/<repo>/<task>/<condition>.
// The home a condition gives a replicate is the tree's .eval-home/ folder (the runner's task "home").
// Usage: bun scripts/text-audit/conditions.ts --mods <repo> --dotfiles <repo> [--task <id>]
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** The pins the conditions are cut from. */
export const PINS = {
  /** mods main after step 2: its pruned AGENTS.md. */
  modsPruned: 'e907681b13bb3c74346379540391f23ed1188520',
  /** mods before step 2's prune: A0's AGENTS.md (the same blob as eval.json's fd1564be33). */
  modsBeforePrune: '168734b1875354287bdf8534b62787606d861605',
  /** dotfiles main after step 2: its pruned AGENTS.md and the skills a mods session's home holds. */
  dotfilesMain: 'f25d703651e9c8a4d8966dc514be869419f972e4',
  /** dotfiles-host-admit-link's visible red test, written for this eval on its base. */
  hostAdmitRedTest: '71e1b3fcb7e8711df03c07ee0ea73fdb0528eac5',
};

export const HOME = '.eval-home';
const PROSE = /\.(md|mdc|mdx)$/;
const FIXTURE = /(^|\/)fixtures?\//;
/** mods' domain text (eval.json B). */
const MODS_DOMAIN = [/^ARCHITECTURE\.md$/, /^README\.md$/, /^notes\//, /^sim\/README\.md$/, /^sim-tui\/README\.md$/, /^\.claude\/skills\//];

/** Whether condition C takes a mods path out: an inventory row of kind skill or spec/architecture doc (inventory.ts modsRows), fixtures kept. */
export const modsRemoved = (path: string) => PROSE.test(path) && path !== 'AGENTS.md' && !FIXTURE.test(path);
/** Whether B keeps it. */
export const modsDomain = (path: string) => MODS_DOMAIN.some((re) => re.test(path));

type Git = (args: string[], input?: string) => string;
const gitIn = (repo: string, env: Record<string, string>): Git => (args, input) => {
  const done = Bun.spawnSync(['git', ...args], { cwd: repo, env: { ...process.env, ...env }, stdin: input === undefined ? 'ignore' : Buffer.from(input), stdout: 'pipe', stderr: 'pipe' });
  if (done.exitCode !== 0) throw new Error('git ' + args.join(' ') + ': ' + done.stderr.toString());
  return done.stdout.toString().trim();
};

type Task = { id: string; repo: 'mods' | 'dotfiles'; base: string; reference: string; acceptance: string[]; visibleRedTest?: string };

if (import.meta.main) {
  const arg = (name: string) => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
  const evalJson = JSON.parse(readFileSync(join(import.meta.dir, 'eval.json'), 'utf8'));
  const repos = { mods: resolve(arg('--mods')!), dotfiles: resolve(arg('--dotfiles')!) };
  const only = arg('--task');
  const scratch = mkdtempSync(join(tmpdir(), 'conditions-'));
  try {
    for (const task of (evalJson.tasks as Task[]).filter((t) => !only || t.id === only)) {
      const repo = repos[task.repo];
      const plain = gitIn(repo, {});
      const index = join(scratch, task.id + '.index');
      const git = gitIn(repo, { GIT_INDEX_FILE: index, GIT_LITERAL_PATHSPECS: '1' });
      const base = plain(['rev-parse', task.base + '^{commit}']);
      const when = plain(['log', '-1', '--format=%cI', base]);
      const dated = gitIn(repo, { GIT_INDEX_FILE: index, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when, GIT_AUTHOR_NAME: 'eval', GIT_AUTHOR_EMAIL: 'eval@localhost', GIT_COMMITTER_NAME: 'eval', GIT_COMMITTER_EMAIL: 'eval@localhost' });
      const commit = (tree: string, parent: string, message: string) => dated(['commit-tree', tree, '-p', parent, '-m', message]);
      const blob = (text: string) => git(['hash-object', '-w', '--stdin'], text);
      const put = (path: string, sha: string, mode = '100644') => git(['update-index', '--add', '--cacheinfo', mode + ',' + sha + ',' + path]);
      const drop = (paths: string[]) => { if (paths.length) git(['update-index', '--force-remove', '-z', '--stdin'], paths.join('\0') + '\0'); };
      const files = () => git(['ls-files', '-z']).split('\0').filter(Boolean);
      const skillsAt = (rev: string) => plain(['ls-tree', '-d', '--name-only', rev + ':skills']).split('\n').filter((s) => s && !s.startsWith('.') && plain(['ls-tree', '--name-only', rev + ':skills/' + s, 'SKILL.md']) !== '');
      const home = (claude: string, skills: string[], rev: string) => {
        put(HOME + '/.claude/CLAUDE.md', claude);
        for (const s of skills) git(['read-tree', '--prefix=' + HOME + '/.claude/skills/' + s + '/', rev + ':skills/' + s]);
      };

      // base': the base and its visible red test.
      let basePrime = base;
      if (task.id === 'dotfiles-host-admit-link') basePrime = plain(['rev-parse', PINS.hostAdmitRedTest + '^{commit}']);
      else if (task.visibleRedTest) {
        git(['read-tree', base]);
        for (const file of task.acceptance) {
          const [mode, , sha] = plain(['ls-tree', task.reference, '--', file]).split(/\s+/);
          put(file, sha!, mode);
        }
        basePrime = commit(git(['write-tree']), base, 'test: the acceptance test of this task (red)');
      }
      plain(['merge-base', '--is-ancestor', base, basePrime]);
      const made: Record<string, string> = { base: basePrime };

      const cut = (name: string, build: () => void) => {
        git(['read-tree', basePrime]);
        build();
        made[name] = commit(git(['write-tree']), basePrime, 'chore: eval text');
      };
      if (task.repo === 'mods') {
        plain(['fetch', '-q', '--no-tags', repos.dotfiles, PINS.dotfilesMain]);
        const pruned = plain(['rev-parse', PINS.modsPruned + ':AGENTS.md']);
        const before = plain(['rev-parse', PINS.modsBeforePrune + ':AGENTS.md']);
        const dotAgents = plain(['rev-parse', PINS.dotfilesMain + ':AGENTS.md']);
        const dotSkills = skillsAt(PINS.dotfilesMain);
        cut('C', () => { drop(files().filter(modsRemoved)); put('AGENTS.md', blob(evalJson.root.mods)); });
        cut('B', () => { drop(files().filter((p) => modsRemoved(p) && !modsDomain(p))); put('AGENTS.md', pruned); });
        cut('A', () => { put('AGENTS.md', pruned); home(dotAgents, dotSkills, PINS.dotfilesMain); });
        cut('A0', () => { put('AGENTS.md', before); home(dotAgents, dotSkills, PINS.dotfilesMain); });
      } else {
        const pruned = plain(['rev-parse', PINS.dotfilesMain + ':AGENTS.md']);
        const domain: string[] = evalJson.domainSkills.dotfiles;
        cut('C', () => put('AGENTS.md', blob(evalJson.root.dotfiles)));
        cut('B', () => { put('AGENTS.md', pruned); home(pruned, domain, basePrime); });
        cut('A', () => { put('AGENTS.md', pruned); home(pruned, skillsAt(basePrime), basePrime); });
      }
      for (const [name, sha] of Object.entries(made)) {
        plain(['update-ref', 'refs/heads/text-audit/eval/' + task.repo + '/' + task.id + '/' + name, sha]);
        console.log([task.id, name, sha].join('\t'));
      }
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
