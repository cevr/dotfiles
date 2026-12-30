import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest, managed, repoChange, sha256, urlChange, type UrlSource, type WatchSource } from './upstreams';

const content = '# Cleaning copy\n\nWalk each string down the ladder.\n';
const source = (hash: string): UrlSource => ({
  name: 'clean-copy',
  url: 'https://paste.example/raw/abc',
  into: ['ui'],
  license: 'none: restate, never copy',
  folded: { hash, date: '2026-11-09' },
});
const noManaged = { outdated: [], modified: [] };

describe('a URL source', () => {
  test('reads as unchanged while its content hashes to the folded hash', () => {
    const change = urlChange(source(sha256(content)), content);
    expect(change.commits).toEqual([]);
    expect(digest([change], noManaged)).toContain('0 of 1 moved');
    expect(digest([change], noManaged)).toContain('Unchanged: clean-copy');
  });

  test('reads as moved once its content changes, naming the URL and both hashes', () => {
    const before = sha256(content);
    const edited = content + 'Cut whole clauses.\n';
    const change = urlChange(source(before), edited);
    expect(change.commits).toEqual(['content changed since 2026-11-09']);
    const text = digest([change], noManaged);
    expect(text).toContain('1 of 1 moved');
    expect(text).toContain('### clean-copy (https://paste.example/raw/abc, none: restate, never copy) → ui');
    expect(text).toContain(`${before.slice(0, 7)}..${sha256(edited).slice(0, 7)}: ${edited.length} bytes now`);
  });
});

describe('a watched directory', () => {
  test('lists a skill folder added since the last read, not an edit to a skill it already had', () => {
    const dir = mkdtempSync(join(tmpdir(), 'upstreams-'));
    const git = (...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
    const commit = (skill: string, text: string) => {
      mkdirSync(join(dir, 'pack/skills', skill), { recursive: true });
      writeFileSync(join(dir, 'pack/skills', skill, 'SKILL.md'), text);
      git('add', 'pack');
      git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', skill);
      return git('rev-parse', 'HEAD');
    };
    try {
      git('init', '-q');
      const read = commit('tdd', 'one');
      const watch: WatchSource = {
        name: 'pack-new-skills',
        repo: 'someone/pack',
        watch: 'pack',
        into: [],
        license: 'MIT',
        folded: { sha: read, date: '2026-12-30' },
      };

      const edited = repoChange(watch, dir, commit('tdd', 'two'));
      expect(digest([edited], noManaged)).toContain('Unchanged: pack-new-skills');

      const added = repoChange(watch, dir, commit('project-goals', 'new'));
      const text = digest([added], noManaged);
      expect(text).toContain('### pack-new-skills (someone/pack, MIT) → watched, nothing folded');
      expect(text).toContain('- new skill: pack/skills/project-goals');
      expect(text).not.toContain('pack/skills/tdd');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the okra-managed check', () => {
  test('gives up on an okra call that hangs and names the timeout in the digest', () => {
    const started = Date.now();
    const m = managed(['sleep', '30'], 300);
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(m.outdated).toEqual(['(okra skills update --dry-run timed out after 0.3 s)']);
    expect(digest([], m)).toContain('timed out');
  });
});
