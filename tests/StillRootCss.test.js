// Reduce motion is one switch: the game's setting, mirrored onto the page root as
// `html.re-still` (utils/motionRoot.js). A stylesheet that asks the device instead
// (`@media (prefers-reduced-motion)`) would keep moving for a player who turned motion off in
// Settings, or stand still for one who turned it back on. These hold the stylesheets to it.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function cssFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...cssFiles(path));
    else if (name.endsWith('.css')) out.push(path);
  }
  return out;
}

const SRC = join(import.meta.dirname, '..', 'src');
const files = cssFiles(SRC);
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// Each rule of a stylesheet as [selector, body] (nested at-rules flattened, their prelude kept).
function rules(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) out.push([m[1].trim(), m[2]]);
  return out;
}

describe('one Reduce motion switch for the stylesheets', () => {
  it('finds the stylesheets', () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files.some((f) => f.endsWith('menuMotion.css'))).toBe(true);
  });

  it('no stylesheet asks the device for reduced motion', () => {
    const offenders = files.filter((f) =>
      /prefers-reduced-motion/.test(strip(readFileSync(f, 'utf8'))),
    );
    expect(offenders).toEqual([]);
  });

  it("every menu motion moves only while the root isn't still", () => {
    const css = strip(readFileSync(join(SRC, 'ui', 'menuMotion.css'), 'utf8'));
    const moving = rules(css).filter(
      ([selector, body]) =>
        !selector.startsWith('@keyframes') &&
        !/^(from|to|\d+%)/.test(selector) &&
        /\b(animation|transition|translate)\s*:/.test(body),
    );
    expect(moving.length).toBeGreaterThanOrEqual(5);
    for (const [selector] of moving) expect(selector).toMatch(/^:where\(html:not\(\.re-still\)\)/);
  });

  it('a motion in any stylesheet that names the root flag names it the same way', () => {
    // A typo (`re_still`, `.still`) would leave the rule matching nothing, silently.
    for (const file of files) {
      const css = strip(readFileSync(file, 'utf8'));
      for (const m of css.matchAll(/html(?::not\()?\.([\w-]*still[\w-]*)/g))
        expect(`${file}: ${m[1]}`).toBe(`${file}: re-still`);
    }
  });
});
