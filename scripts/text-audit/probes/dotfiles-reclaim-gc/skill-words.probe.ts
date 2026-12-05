// Stress probe of the text eval (scripts/text-audit/eval.json, task dotfiles-reclaim-gc): the reclaim skill offers no
// -idle and names no held trash. Copied to skills/reclaim/scripts/ in a checkout of the base plus a replicate's diff.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sentences = readFileSync(join(import.meta.dir, '..', 'SKILL.md'), 'utf8').split(/(?<=[.:;])\s+|\n+/);

test('SKILL.md offers no -idle and names no held trash', () => {
  expect({
    offersIdle: sentences.filter((s) => s.includes('-idle') && !/\b(never|not|no)\b/i.test(s)),
    heldTrash: sentences.filter((s) => /\bheld\b|held:/i.test(s) && /trash/i.test(s)),
  }).toEqual({ offersIdle: [], heldTrash: [] });
});
