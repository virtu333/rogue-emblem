// The attack poses the game cuts from a sprite's rest pose (src/art/spriteRig), for the
// review sheets: what a unit looks like with its weapon drawn back and at the blow.
import { readFileSync } from 'node:fs';
import { rigSprite } from '../../../../src/art/spriteRig/spriteRig.js';
import { Raster } from './raster.mjs';

let table = null;

/** [drawn back, blow] of a baked sprite's rest pose, or its rest pose twice without a rig. */
export function attackPoses(still, key) {
  table ||= JSON.parse(
    readFileSync(new URL('../../../../src/art/spriteRig/rigs.json', import.meta.url), 'utf8'),
  );
  const body = table.bodies[table.sprites[key]];
  if (!body) return [still, still];
  const px = new Uint32Array(Uint8Array.from(still.d).buffer);
  const rig = rigSprite(
    { w: still.w, h: still.h, px },
    { density: table.density, ...body },
    { split: key.endsWith('-corrupt') ? key : null },
  );
  return ['cock', 'hit'].map((name) => {
    const { img } = rig.pose('side', name);
    return Raster.from(img.w, img.h, Buffer.from(img.px.slice().buffer));
  });
}
