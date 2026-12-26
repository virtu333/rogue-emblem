// Mobile texture budget for the rebuilt art. Battle sprites ship pre-rendered
// (tools/bakeRebuiltSprites.mjs) and portraits only as their PC-98 renders: at 1254px
// the two sets decoded to ~410 MB.

import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import manifest from '../src/ui/RebuiltSpriteManifest.json';
import tracedManifest from '../src/ui/TracedSpriteManifest.json';
import pc98Manifest from '../src/ui/Pc98PortraitManifest.json';
import { spritePlacement } from '../src/ui/rebuiltSpritePlacement.js';

const ROOT = path.resolve(__dirname, '..');
const baked = Object.entries(manifest).filter(([, entry]) => !entry.texture);

describe('baked rebuilt sprites', () => {
  it.each(baked)('%s ships as its final tile texture', async (_key, entry) => {
    const file = path.join(ROOT, 'assets/sprites/rebuilt', entry.file);
    expect(fs.existsSync(file)).toBe(true);
    const { width, height } = await sharp(file).metadata();
    const size = spritePlacement(entry.bounds, entry.kind).canvas;
    expect([width, height]).toEqual([size, size]);
    expect(fs.existsSync(path.join(ROOT, 'docs/art/rebuilt-sprite-sources', entry.file))).toBe(
      true,
    );
  });

  it('keeps the full-size sources out of the shipped assets', () => {
    const shipped = fs.readdirSync(path.join(ROOT, 'assets/sprites/rebuilt'));
    const oversized = shipped.filter(
      (name) => fs.statSync(path.join(ROOT, 'assets/sprites/rebuilt', name)).size > 64 * 1024,
    );
    expect(oversized).toEqual([]);
  });
});

// Everything in these folders goes into the web build and both apps. The art a set was
// made from, and any set a newer one replaced, lives under docs/art/ instead.
describe('retired art stays out of the shipped folders', () => {
  const list = (dir) => fs.readdirSync(path.join(ROOT, dir)).sort();

  it.each(['assets', 'public/assets'])('%s', (base) => {
    expect(list(`${base}/portraits`)).toEqual(['pc98']);
    expect(list(`${base}/sprites/nodes`)).toEqual(['event-nodes.png', 'weathered-nodes.png']);
  });

  it('every portrait source that is kept has a shipped render, so no face needs the old file', () => {
    const sources = ['docs/art/legacy-portrait-sources', 'docs/art/rebuilt-portrait-sources']
      .flatMap(list)
      .map((name) => name.replace(/\.png$/, ''));
    expect(sources.length).toBeGreaterThan(100);
    const shipped = new Set(list('assets/portraits/pc98/192').map((n) => n.replace(/\.png$/, '')));
    expect(sources.filter((id) => !shipped.has(id))).toEqual([]);
  });
});

// --- traced battlefield sprites (the default art since 2026-09-24) and PC-98 portraits ----
const JUNK = /(_raw|[-_.]bak|backup|\.orig|~)(\.|$)/i;

describe('traced sprite atlas', () => {
  const dir = path.join(ROOT, 'assets/sprites/traced');

  it('ships only the manifest pages, each within a 2048 px texture', async () => {
    const files = fs.readdirSync(dir).sort();
    expect(files).toEqual([...tracedManifest.pages].sort());
    for (const file of files) {
      const { width, height } = await sharp(path.join(dir, file)).metadata();
      expect(Math.max(width, height)).toBeLessThanOrEqual(2048);
    }
  });

  it('decodes to a small budget for the whole roster (no per-sprite canvases)', async () => {
    let bytes = 0;
    for (const file of tracedManifest.pages) {
      const { width, height } = await sharp(path.join(dir, file)).metadata();
      bytes += width * height * 4;
    }
    // every class, faction, lord and boss x four frames: ~28 MB (the rebuilt sources were ~216)
    expect(bytes / 1e6).toBeLessThan(32);
  });

  it('downloads no more than the first atlas did', () => {
    const bytes = tracedManifest.pages.reduce(
      (sum, file) => sum + fs.statSync(path.join(dir, file)).size,
      0,
    );
    // lossless WebP, few colours a drawing: 0.72 MB (the 96 px PNG pages were 0.85 MB)
    expect(bytes / 1e6).toBeLessThan(0.85);
  });

  it('no sprite ships above 3x its display size', () => {
    for (const [key, s] of Object.entries(tracedManifest.sprites)) {
      // 64 world px on the map (the Entity 128), `density` art px per world px
      const display = s.size / tracedManifest.density;
      expect(display, key).toBeLessThanOrEqual(128);
      expect(s.w, key).toBeLessThanOrEqual(display * 3);
      expect(s.h, key).toBeLessThanOrEqual(display * 3);
    }
  });

  it('is traced from references kept out of the shipped assets', async () => {
    const { ROSTER } = await import('../tools/art/sprite-trace/roster.mjs');
    const shipped = Object.values(ROSTER.sources)
      .map((e) => e.src)
      .filter((src) => src.startsWith('assets/'));
    expect(shipped).toEqual([]);
  });
});

describe('PC-98 portraits', () => {
  const dir = path.join(ROOT, 'assets/portraits/pc98');

  it.each(pc98Manifest.sizes.map((size) => [size]))(
    'every %i px figure is rendered at its display size',
    async (size) => {
      const files = fs.readdirSync(path.join(dir, String(size)));
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) {
        const { width, height } = await sharp(path.join(dir, String(size), file)).metadata();
        expect([width, height], file).toEqual([size, size]);
      }
    },
  );

  it('the whole set stays a few MB, rendered from sources kept out of assets/', () => {
    let bytes = 0;
    const walk = (d) => {
      for (const name of fs.readdirSync(d)) {
        const p = path.join(d, name);
        if (fs.statSync(p).isDirectory()) walk(p);
        else bytes += fs.statSync(p).size;
      }
    };
    walk(dir);
    // 6 MB before the Wardrobe's 14 lazily loaded outfit figures (~0.2 MB, 2026-12-21)
    expect(bytes / 1e6).toBeLessThan(6.5);
    const provenance = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'tools/art/pc98/provenance.json'), 'utf8'),
    );
    const rebuilt = Object.values(provenance.portraits).filter((p) => p.kind === 'rebuilt');
    expect(rebuilt.length).toBeGreaterThan(0);
    for (const p of rebuilt) {
      expect(p.source).toMatch(/^docs\/art\/rebuilt-portrait-sources\//);
      expect(fs.existsSync(path.join(ROOT, p.source))).toBe(true);
    }
  });
});

describe('no raw or backup files in the art the game ships', () => {
  // everything under assets/ is copied to public/assets/ and into the app bundle; raw
  // generations, backups and retired sets live under docs/art/
  it.each(['assets/sprites', 'assets/portraits', 'assets/terrain'])('%s', (rel) => {
    const bad = [];
    const walk = (d) => {
      for (const name of fs.readdirSync(d)) {
        const p = path.join(d, name);
        if (fs.statSync(p).isDirectory()) {
          if (/^(backup|backups|raw|old)$/i.test(name)) bad.push(path.relative(ROOT, p));
          else walk(p);
        } else if (JUNK.test(name)) bad.push(path.relative(ROOT, p));
      }
    };
    walk(path.join(ROOT, rel));
    expect(bad).toEqual([]);
  });

  it('ships no retired sprite set', () => {
    expect(fs.readdirSync(path.join(ROOT, 'assets')).filter((d) => /^sprites-v\d/.test(d))).toEqual(
      [],
    );
  });
});
