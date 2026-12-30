// Deploy previews cost build minutes: a push that changes only tests or docs skips one.
// The rule must never skip a push that changes what the site serves.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ignoreExitCode, onlyIgnorableChanges } from '../tools/netlify/ignorePreview.mjs';

describe('Netlify preview skip', () => {
  it('skips a push that only touches tests, docs, sims, CI or notes', () => {
    expect(
      onlyIgnorableChanges([
        'tests/BoardDressing.test.js',
        'tests/e2e/portrait-rotation.spec.js',
        'docs/specs/omens.md',
        'sim/descent.js',
        '.github/workflows/ci.yml',
        'CLAUDE.md',
        '.claude/rules/items.md',
        '',
      ]),
    ).toBe(true);
  });

  it('builds when anything the site is made from changes', () => {
    for (const path of [
      'src/ui/BoardFrame.js',
      'data/classes.json',
      'public/_headers',
      'assets/audio/music/music_title.mp3',
      'index.html',
      'vite.config.js',
      'package.json',
      'tools/syncData.js',
      'netlify.toml',
      'docs.html',
      'src/docs/readme.md',
    ])
      expect(onlyIgnorableChanges(['tests/x.test.js', path]), path).toBe(false);
    expect(onlyIgnorableChanges([])).toBe(false);
  });

  it('builds whenever it cannot tell', () => {
    const diff = () => ['tests/a.test.js'];
    expect(ignoreExitCode({ base: 'a', head: 'b', diff })).toBe(0);
    expect(ignoreExitCode({ base: '', head: 'b', diff })).toBe(1);
    expect(ignoreExitCode({ base: 'b', head: 'b', diff })).toBe(1);
    const broken = () => {
      throw new Error('unknown revision (shallow clone)');
    };
    expect(ignoreExitCode({ base: 'a', head: 'b', diff: broken })).toBe(1);
  });

  it('applies to deploy previews only, never production', () => {
    const toml = readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8');
    const build = toml.slice(toml.indexOf('[build]'), toml.indexOf('[build.environment]'));
    expect(build).not.toMatch(/ignore/);
    expect(toml).toMatch(
      /\[context\.deploy-preview\]\s*\n\s*ignore = "node tools\/netlify\/ignorePreview\.mjs"/,
    );
  });
});
