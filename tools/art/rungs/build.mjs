#!/usr/bin/env node
// Bake the difficulty banners' skies (paint.mjs) to palette PNGs the choice screen lazy-loads:
//   assets/ui/moments/rungs/<rung>-<tall|wide>.png
// and their hashes in src/ui/momentArtManifest.json (`rungs`).
//   node tools/art/rungs/build.mjs
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import prettier from 'prettier';
import { encodeIndexed } from '../icons/lib/png.mjs';
import { RUNGS, SHAPES, paintRung } from './paint.mjs';

const DIRS = ['assets/ui/moments/rungs', 'public/assets/ui/moments/rungs'];
const MANIFEST = 'src/ui/momentArtManifest.json';

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
manifest.rungs = {};
for (const id of Object.keys(RUNGS)) {
  manifest.rungs[id] = {};
  for (const shape of Object.keys(SHAPES)) {
    const { px, w, h } = paintRung(id, shape);
    const png = encodeIndexed(new Uint8Array(px.buffer), w, h);
    for (const dir of DIRS) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${id}-${shape}.png`), png);
    }
    manifest.rungs[id][shape] = createHash('sha256').update(png).digest('hex').slice(0, 8);
    console.log(`${id}-${shape}.png ${png.length} B`);
  }
}
fs.writeFileSync(
  MANIFEST,
  await prettier.format(JSON.stringify(manifest), {
    ...(await prettier.resolveConfig(MANIFEST)),
    parser: 'json',
  }),
);
