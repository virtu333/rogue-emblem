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
// guardian.js  the Iron Guardian's, six poses of a body of 2x2 tiles
// entity.js    the Entity's, which has no poses
// stage.js     paints any of them for a moment in time
//
// A move is data and a few small functions of its own clock q (ms; the blow lands at H = hit):
//   weapon     the weapon type it is made for (also: a second one); with any other the unit
//              crits as ever
//   hit, hold  when the blow lands, and how long the pose after it is kept
//   home       how it gets back: 'stay' (walks), 'step' (hops), 'flash' (there, then here)
//   poses(H, foe)   [[from, pose number, turned over?]]; pose 11 is the unit standing
//   along, lift   where it is, in the drawing's pixels; trail: when it leaves afterimages
//   body       in place of these three, for a move that puts itself anywhere
//   back, front   what is painted behind the units and before them
//   tint       its afterimages and its flash
//   sky, reach how far above the ground, and left of it and right of its foe, it paints
//   anywhere   it finds its foe in any direction, from where the unit stands (all others need
//              the foe to one side)
//   foot       from the middle of its sprite down to its feet, in sprite pixels (else 24)
//   lands      it comes down next to its foe: on the side with room (else shut.near)
//   after      its length past the blow, if that is not `hold` and the way home
//   still      it has no poses: the fighter stays as it is, and the move (back(stage, q) and
//              draw(stage, q)) is painted about its foe
// A lord's has draw(stage, q) for all of that, `after` for its length past the blow and
// `freeze` for the time it hangs in the air as it lands.
import CASTS from './casts.json';
import onFoot from './onFoot.js';
import mounted from './mounted.js';
import ranged from './ranged.js';
import promoted from './promoted.js';
import bosses from './bosses.js';
import commanders from './commanders.js';
import guardian from './guardian.js';
import entity from './entity.js';
import lords from './lords.js';
import shared from './shared.js';
import { armFor } from '../spriteRig/arms.js';
export { heldBy } from '../spriteRig/arms.js';

export { CritStage, endOf, lengthOf } from './stage.js';

export const MOVES = Object.freeze({
  ...onFoot,
  ...mounted,
  ...ranged,
  ...promoted,
  ...bosses,
  ...commanders,
  ...guardian,
  ...lords,
});
export const BODIES = CASTS.bodies;
/** Who has a move without poses, whatever it strikes with: sprite key -> the move. */
export const STILL = Object.freeze({
  boss_the_entity: entity.entity,
  enemy_entity: entity.entity,
});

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

/** How far off a foe may be: more than any weapon reaches. */
const FAR_REACH = 12;

/**
 * The critical hit `spriteKey` plays with this weapon, or null (the ordinary one).
 * @param {object} blow { weaponType, familyId, distance (in tiles), steep ('up' or 'down': the
 *   foe is above or below rather than to one side) }
 */
export function critFor(spriteKey, blow = {}) {
  const { weaponType, familyId = null, distance = 1, steep = null } = blow;
  if (Object.hasOwn(STILL, spriteKey)) return { name: 'still', move: STILL[spriteKey], far: true };
  const cast = castOf(spriteKey);
  if (!cast || ![cast.move.weapon, cast.move.also].includes(weaponType)) return null;
  const far = ['Bow', 'Tome', 'Light'].includes(weaponType);
  if (far ? distance > FAR_REACH : distance !== 1) return null;
  // an archer is drawn shooting to the side
  if (far && steep && !cast.move.anywhere) return null;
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
/** What a bow's sheet has besides: the same shot at a foe straight above or below. */
const STEEP = ['cock', 'swing', 'hit', 'follow'];
const BOW_POSES = Object.freeze([
  ...SHARED_POSES,
  ...['up', 'down'].flatMap((way) => STEEP.map((name) => `${way}-${name}`)),
]);
/** The poses on the sheet of a body that fights as `kind` ('bow', 'sword' ...). */
export const sharedPoses = (kind) => (kind === 'bow' ? BOW_POSES : SHARED_POSES);

/**
 * How large a fighter is against the one the shared moves were written for (a body's `by`):
 * map sprites were made smaller since, those on foot more (sprite-trace/size-fits.mjs).
 */
export const sharedSize = (rig) => (rig?.rider ? 0.95 : 0.88);

/**
 * The critical hit anyone plays with this weapon (blow as in critFor), or null. What
 * `readyCrit` has to cut for it is named by `arm`.
 */
export function sharedFor(rig, blow = {}) {
  const { weaponType, familyId = null, distance = 1, steep = null } = blow;
  const spell = SPELLS.includes(weaponType);
  const bow = weaponType === 'Bow';
  if (!rig || (!spell && !HELD[weaponType])) return null;
  if (distance > FAR_REACH) return null;
  const far = spell || bow || distance > 1;
  const name = spell
    ? 'spell'
    : bow
      ? { up: 'bowUp', down: 'bowDown' }[steep] || 'bow'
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
