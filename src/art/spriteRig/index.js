// The rig engine and its data in one lazily loaded chunk (ui/unitPoses.js imports it once a
// battle is on screen).
import rigs from './rigs.json';

export { rigSprite } from './spriteRig.js';
export { boundsOf } from './rigPixels.js';

/** A sprite's body record, or null (a sprite with no rig keeps its two baked poses). */
export function rigFor(key) {
  const body = rigs.sprites[key] ?? rigs.sprites[key.replace(/^npc_/, '')];
  return body === undefined ? null : rigs.bodies[body];
}
