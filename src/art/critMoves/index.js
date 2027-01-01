// The critical hits of the battlefield: who has one, what it is made of, and how it plays.
//
// casts.json   what tools/art/crit-poses/ made: for each body its sheet of poses
//              (assets/sprites/crits/<body>.webp, colour numbers for pixels) and for each
//              sprite that shares the body the colours behind those numbers
// onFoot.js, mounted.js, ranged.js, promoted.js, bosses.js   a move for each kind of fighter:
//              the body's own name, or its `move` where several bodies share one
// lords.js     the lords' own, filmed
// shared.js    a move for each weapon, at hand and thrown, for anyone else: with poses cut from
//              the fighter's map sprite (spriteRig/) and the weapon it really uses
// stage.js     paints any of them for a moment in time
//
// A move is data and a few small functions of its own clock q (ms; the blow lands at H = hit):
//   weapon     the weapon type it is made for (also: a second one); with any other the unit
//              crits as ever
//   hit, hold  when the blow lands, and how long the pose after it is kept
//   home       how it gets back: 'stay' (walks), 'step' (hops), 'flash' (there, then here)
//   poses(H)   [[from, pose number, turned over?]]; pose 11 is the unit standing
//   along, lift   where it is, in sprite pixels; trail: when it leaves afterimages
//   body       in place of these three, for a move that puts itself anywhere
//   back, front   what is painted behind the units and before them
//   tint       its afterimages and its flash
//   sky, reach how far above the ground, and left of it and right of its foe, it paints
//   anywhere   a spell that finds its foe in any direction (a bow needs it to one side)
//   after      its length past the blow, if that is not `hold` and the way home
// A lord's has draw(stage, q) for all of that, `after` for its length past the blow and
// `freeze` for the time it hangs in the air as it lands.
import CASTS from './casts.json';
import onFoot from './onFoot.js';
import mounted from './mounted.js';
import ranged from './ranged.js';
import promoted from './promoted.js';
import bosses from './bosses.js';
import lords from './lords.js';
import shared from './shared.js';
import { armOf } from '../spriteRig/arms.js';

export { CritStage, endOf, lengthOf } from './stage.js';

export const MOVES = Object.freeze({
  ...onFoot,
  ...mounted,
  ...ranged,
  ...promoted,
  ...bosses,
  ...lords,
});
export const BODIES = CASTS.bodies;

/** A spell's colours from dark to light, by effect family (combatFx/fxFamilies.js). */
const TONES = {
  thunder: ['#2c5f9e', '#3f86c8', '#8fd0f2', '#e6f6ff'],
  fire: ['#8a2f16', '#d2572c', '#f3a24a', '#fff0bd'],
  wind: ['#2f6b4a', '#4fa36f', '#a8e0b0', '#effbe6'],
  ice: ['#2f6ea3', '#4f93c4', '#a5dcf0', '#e9fbff'],
  light: ['#8a6420', '#d9a441', '#f3d98a', '#fffbe6'],
  dark: ['#33205a', '#6a3fa0', '#b58ae0', '#f1e4ff'],
};

/** The critical hit a sprite's body is drawn for: { name, body, colours, move }, or null. */
export function castOf(spriteKey) {
  const look = Object.hasOwn(CASTS.looks, spriteKey) ? CASTS.looks[spriteKey] : null;
  const body = look && CASTS.bodies[look.body];
  const move = body && MOVES[body.move ?? look.body];
  return move ? { name: look.body, body, colours: look.colours, move } : null;
}

/**
 * The critical hit `spriteKey` plays with this weapon, or null (the ordinary one).
 * @param {object} blow { weaponType, familyId, distance (in tiles) }
 */
export function critFor(spriteKey, { weaponType, familyId = null, distance = 1 } = {}) {
  const cast = castOf(spriteKey);
  if (!cast || ![cast.move.weapon, cast.move.also].includes(weaponType)) return null;
  const far = ['Bow', 'Tome', 'Light'].includes(weaponType);
  if (far ? distance > 3 : distance !== 1) return null;
  return { ...cast, far, tone: TONES[familyId] ?? TONES.fire };
}

const SPELLS = ['Tome', 'Light'];
const HELD = { Sword: 'sword', Axe: 'axe', Lance: 'lance', Bow: 'bow' };
const THROWN = { Sword: 'gale', Axe: 'whirl', Lance: 'hurl' };
export const SHARED = Object.freeze(shared);
/** The poses a shared move asks for, in their order on the sheet (ui/critSheets.js). */
export const SHARED_POSES = Object.freeze([
  'rest',
  'duck',
  'cock',
  'swing',
  'hit',
  'follow',
  'open',
]);

/**
 * What a sprite has to take in its hand to fight with this weapon: null for its own, 'none'
 * for a spell, or a weapon of spriteRig/arms.js.
 * @param {object} rig its record in rigs.json
 */
export function armFor(rig, weaponType) {
  // claws, or a weapon that was never told from the body
  const armed = !['tome', 'staff'].includes(rig.pose);
  if (armed && !rig.grip) return null;
  if (SPELLS.includes(weaponType)) return armed ? 'none' : null;
  return HELD[weaponType] === rig.pose ? null : HELD[weaponType];
}

/** That weapon as rigSprite takes it. */
export const heldBy = (arm) => (arm === 'none' ? { kind: 'tome' } : armOf(arm));

/**
 * The critical hit anyone plays with this weapon (blow as in critFor), or null. What
 * `readyCrit` has to cut for it is named by `arm`.
 */
export function sharedFor(rig, { weaponType, familyId = null, distance = 1 } = {}) {
  const spell = SPELLS.includes(weaponType);
  if (!rig || distance > 3 || (!spell && !HELD[weaponType])) return null;
  const far = spell || weaponType === 'Bow' || distance > 1;
  const name = spell
    ? 'spell'
    : weaponType === 'Bow'
      ? 'bow'
      : distance > 1
        ? THROWN[weaponType]
        : rig.rider
          ? 'ride'
          : HELD[weaponType];
  const tone = TONES[familyId] ?? (spell ? TONES.fire : null);
  return { name, move: shared[name], arm: armFor(rig, weaponType), far, tone };
}

/** Turn a sheet's colour numbers into a fighter's colours, in place (RGBA bytes). */
export function colourSheet(data, colours) {
  const rgb = [];
  for (let i = 0; i < colours.length; i += 2) rgb.push(parseInt(colours.slice(i, i + 2), 16));
  for (let i = 0; i < data.length; i += 4) {
    const at = (data[i] - 1) * 3;
    if (at < 0) data[i + 3] = 0;
    else {
      data[i] = rgb[at];
      data[i + 1] = rgb[at + 1];
      data[i + 2] = rgb[at + 2];
      data[i + 3] = 255;
    }
  }
}
