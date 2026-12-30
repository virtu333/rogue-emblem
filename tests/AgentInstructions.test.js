// CLAUDE.md loads in every coding session, so it stays short; each system's detail is in
// .claude/rules, loaded when a file matching the rule's `paths` is opened. What goes wrong
// quietly: the main file grows back, a rule's paths stop matching so it never loads, a rule
// is missing from the table, or the text names a file that has moved.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const RULES = '.claude/rules/';
const read = (path) => readFileSync(path, 'utf8');
const rules = readdirSync(RULES).filter((name) => name.endsWith('.md'));
const root = read('CLAUDE.md');
const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n');

/** Does any tracked file match a rule's glob (`**`, `*` and [sets])? */
function matchesFile(glob) {
  const source = glob
    .replace(/[.+()]/g, '\\$&')
    .replace(/\*\*\/|\*\*|\*/g, (star) => ({ '**/': '(?:.+/)?', '**': '.+', '*': '[^/]*' })[star]);
  const pattern = new RegExp(`^${source}$`);
  return tracked.some((path) => pattern.test(path));
}

/** Repo paths named in backticks: `src/engine/Foo.js`, or `engine/Foo.js` for one under src. */
function missingFiles(text) {
  const named = [...text.matchAll(/`([\w./-]+\/[\w.-]+\.(?:js|mjs|json|md|css|yml))`/g)];
  return named
    .map(([, path]) => path)
    .filter((path) => !['', 'src/', 'tests/', RULES].some((base) => existsSync(base + path)));
}

describe('instructions for coding agents', () => {
  it('keeps CLAUDE.md under 200 lines', () => {
    expect(root.split('\n').length).toBeLessThan(200);
  });

  it('lists every rule file in its table, and no others', () => {
    const listed = [...root.matchAll(/^\| .+ \| `([\w-]+\.md)` \|$/gm)].map(([, name]) => name);
    expect(listed.sort()).toEqual([...rules].sort());
  });

  it('names only files that exist', () => {
    expect(missingFiles(root), 'CLAUDE.md').toEqual([]);
  });

  describe.each(rules)('%s', (name) => {
    const text = read(RULES + name);

    // A 200K-token session does not load a rule over 40,000 characters.
    it('is short enough to load', () => {
      expect(text.length).toBeLessThan(40_000);
    });

    it('has paths that each match a file', () => {
      const header = text.match(/^---\npaths:\n((?: {2}- '.+'\n)+)---\n/)?.[1] ?? '';
      const paths = [...header.matchAll(/- '(.+)'/g)].map(([, path]) => path);
      expect(paths.length).toBeGreaterThan(0);
      expect(paths.filter((path) => !matchesFile(path))).toEqual([]);
    });

    it('names only files that exist', () => {
      expect(missingFiles(text)).toEqual([]);
    });
  });
});
