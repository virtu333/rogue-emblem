import { existsSync, readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import config from '../vite.config.js';

// The page loads its entry script, everything index.html preloads and everything those
// import statically before the title can show. The battle and the route map are most of the
// game's code, so they must stay behind their dynamic imports (src/utils/sceneLoader.js).

const DIST = new URL('../dist/', import.meta.url);
const LAZY_SCENES = ['BattleScene', 'NodeMapScene', 'HomeBaseScene'];

/** Every JS chunk the page needs at startup, as file names under dist/assets. */
function startupChunks() {
  const html = readFileSync(new URL('index.html', DIST), 'utf8');
  const queue = [...html.matchAll(/assets\/([\w.-]+\.js)/g)].map((m) => m[1]);
  const seen = new Set();
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const code = readFileSync(new URL(`assets/${file}`, DIST), 'utf8');
    for (const m of code.matchAll(/(?:\bimport|\bfrom)\s*["']\.\/([\w.-]+\.js)["']/g))
      queue.push(m[1]);
  }
  return [...seen];
}

describe('startup code', () => {
  it('no hand-named chunk captures a scene (it would drag shared code with it)', () => {
    const { groups } = config({ command: 'build', mode: 'production' }).build.rolldownOptions.output
      .codeSplitting;
    for (const scene of [...LAZY_SCENES, 'TitleScene'])
      for (const group of groups)
        expect(`/repo/src/scenes/${scene}.js`, group.name).not.toMatch(group.test);
  });

  // CI builds before it runs the unit suite; a checkout with no build has nothing to read.
  it.skipIf(!existsSync(new URL('index.html', DIST)))(
    'the built page starts without the battle, route map or Home Base code',
    () => {
      const chunks = startupChunks();
      expect(chunks.some((f) => f.startsWith('vendor-phaser'))).toBe(true);
      for (const scene of LAZY_SCENES)
        expect(chunks.filter((f) => f.startsWith(`${scene}-`))).toEqual([]);
    },
  );
});
