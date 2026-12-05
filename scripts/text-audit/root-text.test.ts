// The always-loaded text of every session on this machine: AGENTS.md (linked as ~/.claude/CLAUDE.md,
// ~/.codex/AGENTS.md and ~/.agents/AGENTS.md) and the name and description of each listed skill.
// The budget test and the date test are red at the text audit's head (2026-12-05) by design: rows D1
// and D2 of its plan turn them green. The listing test is a ratchet: tighten its number, never raise it.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { frontmatter } from './inventory.ts';

const ROOT = join(import.meta.dir, '..', '..');
const TEXT = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8');

/** Bytes AGENTS.md may hold: the audit sorted 4,593 bytes as judgment or held by a check, plus headings and list marks. Tighten only. */
const BUDGET = 5_200;
/** Name plus description of every tracked, listed skill, in bytes, as measured on 2026-12-05. Tighten only. */
const LISTING = 17_365;

test('AGENTS.md fits its budget (row D1)', () => expect(Buffer.byteLength(TEXT)).toBeLessThanOrEqual(BUDGET));

test('AGENTS.md holds no date: a deadline or a status belongs to the tracker and the history (row D2)', () =>
  expect(TEXT.match(/\b20\d\d-\d\d-\d\d\b/g) ?? []).toEqual([]));

test('the skill listing does not grow', () => {
  const files = Bun.spawnSync(['git', 'ls-files', 'skills'], { cwd: ROOT }).stdout.toString().split('\n');
  const listed = files
    .filter((file) => /^skills\/[^./][^/]*\/SKILL\.md$/.test(file))
    .map((file) => frontmatter(readFileSync(join(ROOT, file), 'utf8')))
    .filter((skill) => skill.listed);
  expect(listed.reduce((sum, skill) => sum + Buffer.byteLength(skill.name) + Buffer.byteLength(skill.description), 0)).toBeLessThanOrEqual(LISTING);
});
