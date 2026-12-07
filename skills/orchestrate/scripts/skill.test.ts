// The orchestrate docs check: the protocol stays small, names nothing that was cut, and every link and script it
// names exists. The root's rules (the owner's kept rules among them) are the orchestrator agent's, in the mods repo's
// mods/orchestrate/orchestrator.md, and checked there. Run from anywhere: `bun test skills/orchestrate/scripts/skill.test.ts`.
import { describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const SKILL_DIR = resolve(import.meta.dir, '..');
const REPO = resolve(SKILL_DIR, '..', '..');
const read = (path: string) => readFileSync(path, 'utf8');
const protocol = read(join(SKILL_DIR, 'protocol.md'));
const template = read(join(SKILL_DIR, 'spec-template.md'));
const references = readdirSync(join(SKILL_DIR, 'references'))
  .filter((name) => name.endsWith('.md'))
  .map((name) => join(SKILL_DIR, 'references', name));
const docs = [join(SKILL_DIR, 'protocol.md'), join(SKILL_DIR, 'spec-template.md'), ...references];
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

test('the core stays small: the protocol under 1000 words, the template under 250', () => {
  expect({ protocol: words(protocol) <= 1_000, template: words(template) <= 250 }).toEqual({ protocol: true, template: true });
});

test("the orchestrate dir is no skill: the root's rules are its agent's, so no SKILL.md offers them", () => {
  expect(existsSync(join(SKILL_DIR, 'SKILL.md'))).toBe(false);
});

test('the spec template ends with the closing line', () => expect(template.trimEnd().replace(/```$/, '').trimEnd()).toEndWith('Finish the whole list; be economical.'));

describe('nothing names what was cut', () => {
  const cut: ReadonlyArray<RegExp> = [/end-of-step/, /round-policy/, /rewrite\.md/, /\bTest strength\b/, /\bOn base\b/, /\bBlocker or Major\b/, /`long run`/, /\bbatch mode\b/, /`single fix`/, /third failed round/];
  for (const path of docs)
    test(path.slice(SKILL_DIR.length + 1), () => expect(cut.filter((pattern) => pattern.test(read(path))).map(String)).toEqual([]));
});

describe('links and scripts resolve', () => {
  /** A link's file: relative to the doc, or a `~/` path into this checkout. */
  const target = (doc: string, link: string) => {
    const path = link.split('#')[0]!;
    if (path.startsWith('~/.claude/skills/')) return join(REPO, 'skills', path.slice('~/.claude/skills/'.length));
    if (path.startsWith('~/Developer/personal/dotfiles/')) return join(REPO, path.slice('~/Developer/personal/dotfiles/'.length));
    return resolve(dirname(doc), path);
  };
  for (const doc of docs)
    test(doc.slice(SKILL_DIR.length + 1), () => {
      const text = read(doc);
      const links = [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]!).filter((link) => !/^(https?:|#|mailto:)/.test(link));
      expect(links.filter((link) => !existsSync(target(doc, link)))).toEqual([]);
      // A script of the mods repo (~/Developer/personal/mods/scripts/...) is that repo's to hold.
      const scripts = [...text.matchAll(/([\w.~/-]*?)scripts\/([\w-]+)\.ts/g)]
        .filter(([, prefix]) => !prefix!.endsWith('personal/mods/'))
        .map(([, , name]) => join(SKILL_DIR, 'scripts', `${name}.ts`));
      expect(scripts.filter((path) => !existsSync(path))).toEqual([]);
    });
});
