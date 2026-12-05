#!/usr/bin/env bun
// Splits prose files into claims (one sentence each) and sorts every claim by a probe, never by
// reading it: does it name code that exists in the repo, and does it give an order?
//   restates-code     no order, names a file, a declaration or a package script that exists: cites its file:line
//   names-code        no order, names only a word some tracked file holds (cite starts with ~): weak, a person sorts it
//   enforced-already  an order that names a check that exists (a test, a lint, a gate script): cites it
//   order-unanchored  an order that names no existing check: a person sorts it into
//                     "enforceable, check to add" or "judgment"
//   narrative         no order and nothing that resolves: a person sorts it into judgment or delete
//   example           fenced code
//   heading           a heading or table rule
// Usage: bun scripts/text-audit/claims.ts --repo <dir> --out <tsv> <file...>
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
};

const CODE = /\.(ts|tsx|js|mjs|json|sh|toml|tla|cfg|py|plist|yaml|yml)$/;
const CHECK = /(\.test\.tsx?$|^lint\/|^scripts\/(gate|effect-debt|fork-checks|accept|spec|merge-check|no-wait|leaks|typecheck|no-prose-state)|scripts\/check\.sh$|\.oxlintrc|\.tla$|^claude\/hooks\/)/;
const ORDER = /\b(never|must|always|do not|don't|should|only|prefer|required|forbidden|cannot|may not|stays?|keep|no new|not allowed)\b|^(run|keep|read|use|stage|put|add|open|mark|commit|push|ask|check|write|name|give|take|move|prefix|reserve|default|delete|remove|list|record|file)\b/i;

export function index(repo: string) {
  const files = Bun.spawnSync(['git', 'ls-files', '-z'], { cwd: repo }).stdout.toString().split('\0').filter(Boolean);
  const set = new Set(files);
  const byBase = new Map<string, string[]>();
  for (const f of files) {
    const b = f.slice(f.lastIndexOf('/') + 1);
    byBase.set(b, [...(byBase.get(b) ?? []), f]);
  }
  const def = new Map<string, string>();
  const first = new Map<string, string>();
  const code = files.filter((f) => CODE.test(f) && !f.includes('node_modules/') && !f.includes('__snapshots__') && !f.includes('/golden/'));
  for (const f of [...code.filter((x) => !/\.test\./.test(x)), ...code.filter((x) => /\.test\./.test(x))]) {
    const full = join(repo, f);
    if (!existsSync(full)) continue;
    const lines = readFileSync(full, 'utf8').split('\n');
    if (lines.length > 20000) continue;
    lines.forEach((line, i) => {
      for (const m of line.matchAll(/\b(?:const|let|function\*?|class|type|interface|enum)\s+([A-Za-z_$][\w$]{2,})/g)) if (!def.has(m[1])) def.set(m[1], f + ':' + (i + 1));
      for (const m of line.matchAll(/[A-Za-z_$][\w$-]{3,}/g)) if (!first.has(m[0])) first.set(m[0], f + ':' + (i + 1));
    });
  }
  const scripts = existsSync(join(repo, 'package.json')) ? readFileSync(join(repo, 'package.json'), 'utf8').split('\n') : [];
  return { set, byBase, def, first, scripts };
}

/** The file:line a backticked token names, or nothing. */
export function resolve(token: string, ix: ReturnType<typeof index>, near: string | undefined): string | undefined {
  const t = token.trim().replace(/[.,;:]+$/, '');
  if (!t || /[<>*]/.test(t.split(/\s/)[0]) && !t.includes(' ')) return undefined;
  const run = /^bun (?:run )?([\w:-]+)$/.exec(t);
  if (run) {
    const at = ix.scripts.findIndex((l) => l.includes('"' + run[1] + '":'));
    if (at >= 0) return 'package.json:' + (at + 1);
  }
  const head = t.split(/[\s(]/)[0].replace(/\/$/, '');
  if (head.includes('/') || /\.\w+$/.test(head)) {
    if (ix.set.has(head)) return head + ':1';
    if (near && ix.set.has(near + '/' + head)) return near + '/' + head + ':1';
    if ([...ix.set].some((f) => f.startsWith(head + '/'))) return head + '/';
    const based = ix.byBase.get(head.slice(head.lastIndexOf('/') + 1));
    if (based?.length === 1) return based[0] + ':1';
    if (based && near) {
      const mine = based.find((f) => f.startsWith(near + '/'));
      if (mine) return mine + ':1';
    }
  }
  const id = /[A-Za-z_$][\w$-]{3,}$/.exec(head.replace(/\(.*$/, '').split('.').pop() ?? '')?.[0];
  if (id) return ix.def.get(id) ?? (ix.first.has(id) ? '~' + ix.first.get(id) : undefined);
  return undefined;
}

export type Claim = { file: string; line: number; klass: string; bytes: number; cite: string; text: string };

export function claims(file: string, text: string, ix: ReturnType<typeof index>): Claim[] {
  const out: Claim[] = [];
  const push = (line: number, klass: string, body: string, cite = '') =>
    out.push({ file, line, klass, bytes: Buffer.byteLength(body), cite, text: body.replace(/\s+/g, ' ').slice(0, 140) });
  const lines = text.split('\n');
  let fence = false;
  let front = lines[0] === '---';
  let near: string | undefined;
  lines.forEach((raw, i) => {
    if (front) {
      if (i > 0 && raw === '---') front = false;
      return push(i + 1, 'heading', raw + '\n');
    }
    if (/^\s*(```|~~~)/.test(raw)) {
      fence = !fence;
      return push(i + 1, 'example', raw + '\n');
    }
    if (fence) return push(i + 1, 'example', raw + '\n');
    if (!raw.trim()) return;
    if (/^\s*(#{1,6} |\|?[\s:|-]+\|?$)/.test(raw)) return push(i + 1, 'heading', raw + '\n');
    const lead = /^\s*[-*] `([\w./-]+)`/.exec(raw)?.[1]?.replace(/\/$/, '');
    if (lead && [...ix.set].some((f) => f.startsWith(lead + '/'))) near = lead;
    else if (/^\s*[-*] /.test(raw) && !/^\s{2,}/.test(raw)) near = undefined;
    for (const sentence of raw.replace(/^\s*([-*]|\d+\.)\s+/, '').split(/(?<=[.;!?])\s+(?=[A-Z`("'\[])/)) {
      if (!sentence.trim()) continue;
      const cites = [...sentence.matchAll(/`([^`]+)`/g)].map((m) => resolve(m[1], ix, near)).filter((c): c is string => Boolean(c));
      const order = ORDER.test(sentence.trim());
      const check = cites.find((c) => !c.startsWith('~') && CHECK.test(c));
      if (order && check) push(i + 1, 'enforced-already', sentence, check);
      else if (order) push(i + 1, 'order-unanchored', sentence, cites[0] ?? '');
      else if (cites.some((c) => !c.startsWith('~'))) push(i + 1, 'restates-code', sentence, cites.find((c) => !c.startsWith('~')));
      else if (cites.length) push(i + 1, 'names-code', sentence, cites[0]);
      else push(i + 1, 'narrative', sentence);
    }
  });
  return out;
}

if (import.meta.main) {
  const repo = arg('--repo')!;
  const out = arg('--out')!;
  const files = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'));
  const ix = index(repo);
  const all = files.flatMap((f) => claims(f, readFileSync(join(repo, f), 'utf8'), ix));
  writeFileSync(out, ['file\tline\tclass\tbytes\tcite\ttext', ...all.map((c) => [c.file, c.line, c.klass, c.bytes, c.cite, c.text].join('\t'))].join('\n') + '\n');
  const sum = new Map<string, { n: number; b: number }>();
  for (const c of all) for (const k of [c.file + '\t' + c.klass, '(all)\t' + c.klass]) {
    const t = sum.get(k) ?? { n: 0, b: 0 };
    t.n += 1;
    t.b += c.bytes;
    sum.set(k, t);
  }
  console.log(['file\tclass\tclaims\tbytes', ...[...sum].sort(([a], [b]) => a.localeCompare(b)).map(([k, t]) => k + '\t' + t.n + '\t' + t.b)].join('\n'));
}
