// The rig engine and its data in one lazily loaded chunk (ui/unitPoses.js imports it once a
// battle is on screen).
import rigs from './rigs.json';
import drawn from './drawnPoses.json';
import { drawnSprite } from './drawnPoses.js';

export { rigSprite } from './spriteRig.js';
export { armFor, armThrown, heldBy } from './arms.js';
export { boundsOf } from './rigPixels.js';

/** A sprite's body record, or null (a sprite with no rig keeps its rest pose). */
export function rigFor(key) {
  const body = rigs.sprites[key] ?? rigs.sprites[key.replace(/^npc_/, '')];
  return body === undefined ? null : { density: rigs.density, ...rigs.bodies[body] };
}

/** The poses drawn for a sprite by hand or from film, or null (most have the rig's alone). */
export const drawnFor = (key) => drawnSprite(drawn, key);
