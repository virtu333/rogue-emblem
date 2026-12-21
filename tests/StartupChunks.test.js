// Startup loads only what the title needs: the battle, route map and Home Base scenes
// come later (sceneLoader's lazy starts, warmed in the background once the title shows).
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import viteConfig from '../vite.config.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

describe('startup bundle', () => {
  const { manualChunks } = viteConfig({ command: 'build', mode: 'production' }).build.rollupOptions
    .output;

  it('never pins a scene into a named chunk (that dragged them into startup)', () => {
    for (const scene of ['BattleScene', 'NodeMapScene', 'HomeBaseScene', 'TitleScene'])
      expect(manualChunks(`/repo/src/scenes/${scene}.js`)).toBeUndefined();
    expect(manualChunks('/repo/node_modules/phaser/dist/phaser.js')).toBe('vendor-phaser');
  });

  // CI's test job builds before the unit tests, so this reads the shipped page there.
  it.runIf(existsSync(join(ROOT, 'dist/index.html')))(
    'starts without the battle or route-map scene code',
    () => {
      const html = readFileSync(join(ROOT, 'dist/index.html'), 'utf8');
      const entry = html.match(/<script[^>]+src="\.\/assets\/(index-[^"]+\.js)"/)[1];
      const preloads = [...html.matchAll(/modulepreload"[^>]*href="\.\/assets\/([^"]+)"/g)].map(
        (m) => m[1],
      );
      // Everything the entry imports statically, followed through its imports.
      const seen = new Set();
      const visit = (file) => {
        if (seen.has(file)) return;
        seen.add(file);
        const code = readFileSync(join(ROOT, 'dist/assets', file), 'utf8');
        for (const m of code.matchAll(
          /(?:^|[;}\s])import\s*(?:[^'"()]*?from\s*)?["']\.\/([^"']+)["']/g,
        ))
          visit(m[1]);
      };
      visit(entry);
      for (const p of preloads) visit(p);
      const sceneCode = readdirSync(join(ROOT, 'dist/assets')).filter((f) =>
        /^(BattleScene|NodeMapScene|HomeBaseScene|scene-battle|scene-nodemap)-.*\.js$/.test(f),
      );
      expect(sceneCode.length).toBeGreaterThan(0);
      for (const f of sceneCode) expect(seen.has(f), f).toBe(false);
    },
  );
});
