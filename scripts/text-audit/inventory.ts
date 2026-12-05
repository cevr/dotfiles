#!/usr/bin/env bun
// Inventory of the agent-facing prose in dotfiles and mods: one row per tracked file, with its
// bytes, kind and how it reaches an agent, then the totals and what a fresh session carries.
// Usage: bun scripts/text-audit/inventory.ts --dotfiles <dir> --mods <dir> --out <tsv> [--observed <ids file>]
//          [--skip <prefix>] [--audit <tsv> --run-in mods|dotfiles]
// Each row carries a unique line (40+ characters that no other inventoried file of either repo holds),
// or "no unique line". --audit writes the eval's leak-audit inventory (path, unique) for a run in one
// repo: the other repo's files as that run's home installs them; files with no unique line are named
// on stdout. --skip leaves out tracked paths under a prefix (a condition's .eval-home/).
// It reads tracked files only (git ls-files) plus, for the listing a session sees, the SKILL.md
// frontmatter of the live skills folder; it prints no file content.
import { existsSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

type Row = { repo: string; path: string; bytes: number; kind: string; load: string; alwaysBytes: number; owner: string; note: string; unique?: string };

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
};
const skipped = process.argv.flatMap((a, i) => (process.argv[i - 1] === '--skip' ? [a] : []));
const tracked = (dir: string) =>
  Bun.spawnSync(['git', 'ls-files', '-z'], { cwd: dir }).stdout.toString().split('\0').filter((p) => p && !skipped.some((s) => p.startsWith(s)));
const size = (file: string) => (existsSync(file) ? statSync(file).size : 0);
const bytes = (text: string) => Buffer.byteLength(text);

/** name, description and whether the model is offered the skill, from a SKILL.md's frontmatter. */
export function frontmatter(text: string) {
  const m = /^---\n([\s\S]*?)\n---/.exec(text);
  const body = m?.[1] ?? '';
  const field = (key: string) => {
    const one = new RegExp('^' + key + ':[ \\t]*(.*)$', 'm').exec(body);
    if (!one) return '';
    let v = one[1].trim();
    if (v === '>' || v === '|' || v === '>-' || v === '|-' || v === '') {
      const rest = body.slice(one.index + one[0].length).split('\n').slice(1);
      const lines: string[] = [];
      for (const line of rest) {
        if (/^\S/.test(line)) break;
        lines.push(line.trim());
      }
      v = lines.join(' ').trim();
    }
    return v.replace(/^(["'])([\s\S]*)\1$/, '$2');
  };
  return { name: field('name'), description: field('description'), listed: !/^disable-model-invocation:\s*true\s*$/m.test(body) };
}


/** The marker a row with no unique line carries in the unique column. */
export const NO_UNIQUE = 'no unique line';

/**
 * For each file, a line of it (trimmed, 40+ characters) that no other file holds anywhere, a SKILL.md's
 * description first (the part of it a session's skill listing shows); undefined when it has none.
 */
export function uniqueLines(texts: ReadonlyMap<string, string>): Map<string, string | undefined> {
  const all = [...texts];
  const out = new Map<string, string | undefined>();
  for (const [path, text] of all) {
    const lines = text.split('\n').map((l) => l.trim());
    const fm = basename(path) === 'SKILL.md' ? /^---\n([\s\S]*?)\n---/.exec(text)?.[1] : undefined;
    const described = fm === undefined ? undefined : /^description:[ \t]*(.*)$/m.exec(fm);
    const head = described === null || described === undefined ? [] : [/^[>|]-?$|^$/.test(described[1].trim()) ? (fm!.slice(described.index + described[0].length).split('\n')[1] ?? '').trim() : described[1].trim().replace(/^(["'])([\s\S]*)\1$/, '$2')];
    const candidates = [...new Set([...head, ...lines])].filter((l) => l.length >= 40 && !l.includes('\t'));
    out.set(path, candidates.find((c) => all.every(([other, body]) => other === path || !body.includes(c))));
  }
  return out;
}

/** Where a file of `repo` sits in a replicate run in `runIn`: its own path, or the home path a session's setup links it to; undefined when it never reaches that run. */
export function auditPath(repo: string, path: string, runIn: string): string | undefined {
  if (repo === runIn) return path;
  if (repo !== 'dotfiles') return undefined;
  if (path === 'AGENTS.md') return '.claude/CLAUDE.md';
  const skill = /^skills\/([^/.][^/]*)\//.exec(path);
  return skill ? '.claude/' + path : undefined;
}

const PROSE = /\.(md|mdc|mdx)$/;
/** Whether `text` names `path` itself, not a longer path that ends with it. */
const names = (text: string, path: string) => new RegExp('(^|[^/\\w.-])' + path.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&') + '(?![\\w/-])', 'm').test(text);

function dotfilesRows(dir: string): Row[] {
  const lock = JSON.parse(readFileSync(join(dir, 'skills/.skill-lock.json'), 'utf8')).skills as Record<string, { source: string }>;
  const folds = JSON.parse(readFileSync(join(dir, 'skills/upstreams/upstreams.json'), 'utf8')) as { name: string; into: string[] }[];
  const foldedInto = (skill: string) =>
    folds.filter((f) => f.into.some((t) => t === skill || (t.endsWith('*') && skill.startsWith(t.slice(0, -1))))).map((f) => f.name);
  const files = tracked(dir);
  const always = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
  const skillTexts = files.filter((f) => /^skills\/[^/]+\/SKILL\.md$/.test(f)).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  const rows: Row[] = [];
  for (const path of files) {
    const generatedAgent = /^(agents\/[^/]+\.md|codex\/agents\/.+)$/.test(path);
    if (!PROSE.test(path) && !generatedAgent) continue;
    const b = size(join(dir, path));
    const row: Row = { repo: 'dotfiles', path, bytes: b, kind: 'spec/architecture doc', load: 'never', alwaysBytes: 0, owner: 'own', note: '' };
    const skill = /^skills\/([^/]+)\//.exec(path)?.[1];
    if (path === 'AGENTS.md') {
      Object.assign(row, { kind: 'root-instructions', load: 'always', alwaysBytes: b, note: 'global: ~/.claude/CLAUDE.md, ~/.codex/AGENTS.md and ~/.agents/AGENTS.md link here' });
    } else if (generatedAgent) {
      const text = readFileSync(join(dir, path), 'utf8');
      const written = text.includes('Written by skills/orchestrate/scripts/agents.ts');
      Object.assign(row, written
        ? { kind: 'generated', load: 'role-prompt', owner: 'generated-from:skills/orchestrate/protocol.md+skills/loop/safety.md' }
        : { kind: 'rule', load: 'role-prompt', note: 'hand-written agent definition' });
    } else if (skill === '.system') {
      Object.assign(row, { kind: 'upstream-managed', load: 'never', owner: 'system', note: 'Codex system skill; OpenCode skips dot folders' });
    } else if (skill) {
      const managed = lock[skill];
      const from = foldedInto(skill);
      row.load = 'on-demand';
      if (managed) Object.assign(row, { kind: 'upstream-managed', owner: 'okra:' + managed.source });
      else if (skill.startsWith('principle-')) Object.assign(row, { kind: 'rule', owner: from.length ? 'own-fold:' + from.join(',') : 'own' });
      else Object.assign(row, { kind: 'skill', owner: from.length ? 'own-fold:' + from.join(',') : 'own' });
      if (path === 'skills/' + skill + '/SKILL.md') {
        const fm = frontmatter(readFileSync(join(dir, path), 'utf8'));
        if (fm.listed) row.alwaysBytes = bytes(fm.name) + bytes(fm.description);
        row.note = fm.listed ? 'listed in every session (name and description)' : 'not listed (disable-model-invocation)';
      }
    } else if (names(always, path) || names(skillTexts, path)) {
      Object.assign(row, { load: 'on-demand', note: names(always, path) ? 'named in AGENTS.md' : 'named in a SKILL.md' });
    }
    rows.push(row);
  }
  return rows;
}

function modsRows(dir: string): Row[] {
  const files = tracked(dir);
  const always = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
  const skillTexts = files.filter((f) => /^\.claude\/skills\//.test(f) && PROSE.test(f)).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  const rows: Row[] = [];
  for (const path of files) {
    const agentsJson = path === 'mods/orchestrate/agents.json';
    if (!PROSE.test(path) && !agentsJson) continue;
    const b = size(join(dir, path));
    const row: Row = { repo: 'mods', path, bytes: b, kind: 'spec/architecture doc', load: 'never', alwaysBytes: 0, owner: 'own', note: '' };
    if (path === 'AGENTS.md') Object.assign(row, { kind: 'root-instructions', load: 'always', alwaysBytes: b });
    else if (agentsJson) Object.assign(row, { kind: 'generated', load: 'role-prompt', owner: 'generated-from:dotfiles skills/orchestrate/protocol.md (scripts/agents.ts)' });
    else if (path.startsWith('.claude/skills/')) {
      Object.assign(row, { kind: 'skill', load: 'on-demand' });
      if (basename(path) === 'SKILL.md') {
        const fm = frontmatter(readFileSync(join(dir, path), 'utf8'));
        if (fm.listed) row.alwaysBytes = bytes(fm.name) + bytes(fm.description);
        row.note = fm.listed ? 'listed in every session opened in mods' : 'not listed (disable-model-invocation)';
      }
    } else if (/(^|\/)fixtures?\//.test(path)) row.note = 'test fixture';
    else if (basename(path) === 'SKILL.md') Object.assign(row, { kind: 'skill', load: 'on-demand', note: 'a plugin registers it' });
    else if (names(always, path) || (path === 'README.md' && /\bthe README\b/.test(always))) Object.assign(row, { load: 'on-demand', note: 'named in AGENTS.md' });
    else if (names(skillTexts, path)) Object.assign(row, { load: 'on-demand', note: 'named in a skill' });
    rows.push(row);
  }
  return rows;
}

function totals(rows: Row[]) {
  const by = new Map<string, { files: number; bytes: number; always: number }>();
  for (const r of rows) {
    for (const key of [r.repo + '\t(all)\t(all)', r.repo + '\t' + r.kind + '\t(all)', r.repo + '\t' + r.kind + '\t' + r.load]) {
      const t = by.get(key) ?? { files: 0, bytes: 0, always: 0 };
      t.files += 1;
      t.bytes += r.bytes;
      t.always += r.alwaysBytes;
      by.set(key, t);
    }
  }
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([k, t]) => [k, t.files, t.bytes, t.always].join('\t'));
}

/** The skills a session is offered from one live skills folder (dot folders skipped, one per folder name): id, listing bytes, tracked or not. */
function liveListing(skillsDir: string, trackedIn: Set<string>, prefix: string) {
  const out: { id: string; bytes: number; tracked: boolean }[] = [];
  if (!existsSync(skillsDir)) return out;
  const walk = (d: string, depth: number) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      let isDir = e.isDirectory();
      if (e.isSymbolicLink()) { try { isDir = statSync(p).isDirectory(); } catch { isDir = false; } }
      if (!isDir || e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const file = join(p, 'SKILL.md');
      if (existsSync(file)) {
        const fm = frontmatter(readFileSync(file, 'utf8'));
        const rel = prefix + p.slice(skillsDir.length + 1) + '/SKILL.md';
        if (fm.listed && !out.some((o) => o.id === e.name)) out.push({ id: e.name, bytes: bytes(fm.name) + bytes(fm.description), tracked: trackedIn.has(rel) });
      } else if (depth < 2) walk(p, depth + 1);
    }
  };
  walk(skillsDir, 0);
  return out;
}

if (import.meta.main) {
  const dot = arg('--dotfiles')!;
  const mods = arg('--mods')!;
  const out = arg('--out')!;
  const rows = [...dotfilesRows(dot), ...modsRows(mods)];
  const unique = uniqueLines(new Map(rows.map((r) => [r.repo + ':' + r.path, readFileSync(join(r.repo === 'mods' ? mods : dot, r.path), 'utf8')])));
  for (const r of rows) r.unique = unique.get(r.repo + ':' + r.path);
  const head = ['repo', 'path', 'bytes', 'kind', 'load', 'always_bytes', 'owner', 'note', 'unique'].join('\t');
  writeFileSync(out, [head, ...rows.map((r) => [r.repo, r.path, r.bytes, r.kind, r.load, r.alwaysBytes, r.owner, r.note, r.unique ?? NO_UNIQUE].join('\t'))].join('\n') + '\n');
  const none = rows.filter((r) => r.unique === undefined);
  console.log('# no unique line (' + none.length + ' of ' + rows.length + '): ' + none.map((r) => r.repo + ':' + r.path).join(' '));
  const audit = arg('--audit');
  if (audit) {
    const runIn = arg('--run-in')!;
    const kept = rows.flatMap((r) => {
      const at = auditPath(r.repo, r.path, runIn);
      return at === undefined || r.unique === undefined ? [] : [at + '\t' + r.unique];
    });
    writeFileSync(audit, ['path\tunique', ...kept].join('\n') + '\n');
    console.log('# audit inventory for a run in ' + runIn + ': ' + kept.length + ' rows; left out for no unique line: ' + none.filter((r) => auditPath(r.repo, r.path, runIn) !== undefined).map((r) => r.repo + ':' + r.path).join(' '));
  }
  const lines = ['# totals: repo, kind, load, files, bytes, always_bytes', ...totals(rows)];

  // What a fresh session carries. The rule is the fork's (packages/core/src/instruction-discovery.ts:
  // the project's AGENTS.md walking up, plus ~/.claude/CLAUDE.md when the global AGENTS.md is missing,
  // one copy per real path; packages/core/src/config/plugin/skill-file.ts: a skill is listed unless
  // disable-model-invocation). Listing bytes are name plus description, without the wrapping tags.
  const dotAgents = join(dot, 'AGENTS.md');
  const modsAgents = join(mods, 'AGENTS.md');
  const global = listingOf(join(dot, 'skills'), new Set(tracked(dot)), 'skills/');
  const local = listingOf(join(mods, '.claude/skills'), new Set(tracked(mods)), '.claude/skills/');
  const sum = (xs: { bytes: number }[]) => xs.reduce((n, x) => n + x.bytes, 0);
  lines.push(
    '# always-loaded bytes of a fresh session (root instructions; skill listing)',
    'dotfiles session\troot ' + size(dotAgents) + '\tlisting ' + sum(global) + ' (' + global.length + ' skills, ' + global.filter((s) => s.tracked).length + ' tracked)\ttotal ' + (size(dotAgents) + sum(global)),
    'mods session\troot ' + (size(modsAgents) + size(dotAgents)) + ' (mods ' + size(modsAgents) + ' + global ' + size(dotAgents) + ')\tlisting ' + (sum(global) + sum(local)) + ' (' + (global.length + local.length) + ' skills)\ttotal ' + (size(modsAgents) + size(dotAgents) + sum(global) + sum(local)),
  );
  const observed = arg('--observed');
  if (observed) {
    const seen = readFileSync(observed, 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
    const predicted = new Set(global.map((s) => s.id));
    lines.push(
      '# observed listing of one real session opened in dotfiles, against the prediction',
      'observed ' + seen.length + '\tpredicted ' + predicted.size,
      'observed, not predicted (' + seen.filter((s) => !predicted.has(s)).length + '): ' + seen.filter((s) => !predicted.has(s)).join(' '),
      'predicted, not observed (' + [...predicted].filter((s) => !seen.includes(s)).length + '): ' + [...predicted].filter((s) => !seen.includes(s)).join(' '),
    );
  }
  writeFileSync(out.replace(/\.tsv$/, '') + '-summary.txt', lines.join('\n') + '\n');
  console.log(lines.join('\n'));
}

function listingOf(dir: string, trackedIn: Set<string>, prefix: string) {
  return liveListing(realpathSync(dir), trackedIn, prefix);
}
