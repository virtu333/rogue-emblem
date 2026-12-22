// public/_headers pins some files for a year (`immutable`). That is right only for a file
// whose name changes whenever its bytes do; a stable-named file under such a rule would
// keep its old bytes on players' devices after a deploy.
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function immutableRules() {
  const rules = [];
  let path = null;
  for (const line of readFileSync(join(ROOT, 'public/_headers'), 'utf8').split('\n')) {
    if (/^\S/.test(line) && !line.startsWith('#')) path = line.trim();
    else if (path && /^\s+Cache-Control:.*immutable/.test(line)) rules.push(path);
  }
  return rules;
}

/** Netlify's matching: `*` matches any run of characters. */
const matcher = (rule) =>
  new RegExp(`^${rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
const sitePaths = (dir) => walk(dir).map((f) => `/${relative(dir, f).split('\\').join('/')}`);

// A Vite content hash (name-3FW3ypcb.js) or the audio build's SHA-256 folder.
const HASHED = /(-[A-Za-z0-9_-]{8}\.(js|css)$)|^\/assets\/audio\/versioned\//;

describe('long-lived cache rules', () => {
  const rules = immutableRules().map(matcher);

  it('caches the hashed code bundles for a year', () => {
    expect(rules.some((r) => r.test('/assets/index-3FW3ypcb.js'))).toBe(true);
    expect(rules.some((r) => r.test('/assets/index-3FW3ypcb.css'))).toBe(true);
  });

  it('never pins a stable-named file shipped from public/', () => {
    const pinned = sitePaths(join(ROOT, 'public')).filter(
      (p) => rules.some((r) => r.test(p)) && !HASHED.test(p),
    );
    expect(pinned).toEqual([]);
    // The art under /assets/ keeps stable names.
    expect(rules.some((r) => r.test('/assets/portraits/pc98/edric.png'))).toBe(false);
  });

  it.runIf(existsSync(join(ROOT, 'dist/assets')))('pins only hashed files in the build', () => {
    const pinned = sitePaths(join(ROOT, 'dist')).filter(
      (p) => rules.some((r) => r.test(p)) && !HASHED.test(p),
    );
    expect(pinned).toEqual([]);
  });
});
