// The inventory's unique line: the line the eval's leak audit searches for in a replicate's system text and tool
// results, so it must sit in its own file and in no other inventoried file of either repo.
import { expect, test } from 'bun:test';
import { auditPath, uniqueLines } from './inventory.ts';

const LONG = 'This line is long enough to be searched for on its own.';

test('a file gets its first 40+ character line no other file holds; a file whose long lines all occur elsewhere gets none', () => {
  const texts = new Map([
    ['a.md', '# A\n\nshort\n' + LONG + '\nA second line, also long enough to stand on its own here.\n'],
    ['b.md', '# B\n\n  ' + LONG + '  \nB has a line of its own that no other file holds at all.\n'],
    ['c.md', '# C\n\nThe text of C: ' + LONG + '\n'],
    ['d.md', '# D\n\nonly short lines here\n'],
  ]);
  expect(Object.fromEntries(uniqueLines(texts))).toEqual({
    'a.md': 'A second line, also long enough to stand on its own here.',
    'b.md': 'B has a line of its own that no other file holds at all.',
    'c.md': 'The text of C: ' + LONG,
    'd.md': undefined,
  });
});

test("a SKILL.md's description comes first, as a single line or the first line of a folded block", () => {
  const texts = new Map([
    ['skills/x/SKILL.md', '---\nname: x\ndescription: "Use this skill to do x, whenever x is wanted by anyone."\n---\n\nThe body of the x skill, which a listing never shows.\n'],
    ['skills/y/SKILL.md', '---\nname: y\ndescription: >\n  Use this skill to do y, whenever y is wanted by anyone.\n  More words.\n---\n\nThe body of the y skill, which a listing never shows.\n'],
  ]);
  expect(Object.fromEntries(uniqueLines(texts))).toEqual({
    'skills/x/SKILL.md': 'Use this skill to do x, whenever x is wanted by anyone.',
    'skills/y/SKILL.md': 'Use this skill to do y, whenever y is wanted by anyone.',
  });
});

test('a run in mods sees dotfiles only as its home installs it; a run in dotfiles sees no mods file', () => {
  expect([
    auditPath('mods', 'ARCHITECTURE.md', 'mods'),
    auditPath('dotfiles', 'AGENTS.md', 'mods'),
    auditPath('dotfiles', 'skills/reclaim/SKILL.md', 'mods'),
    auditPath('dotfiles', 'skills/.system/x/SKILL.md', 'mods'),
    auditPath('dotfiles', 'docs/notes.md', 'mods'),
    auditPath('dotfiles', 'skills/reclaim/SKILL.md', 'dotfiles'),
    auditPath('mods', 'AGENTS.md', 'dotfiles'),
  ]).toEqual(['ARCHITECTURE.md', '.claude/CLAUDE.md', '.claude/skills/reclaim/SKILL.md', undefined, undefined, 'skills/reclaim/SKILL.md', undefined]);
});
