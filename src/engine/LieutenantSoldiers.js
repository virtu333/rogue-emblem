// LieutenantSoldiers.js — who fights at the Lieutenant's marked stop (LieutenantMark.js,
// docs/specs/lieutenant-marks.md). Pure, a leaf: no Phaser, no draw.
//
// A marked stop's garrison is the act's own, except that a third of it at least is his: the
// classes the hooded look is drawn for (PortraitVariants.HOODED_CLASSES). While his share is
// short, a foot soldier the map drew becomes the hooded class nearest to it, of the same tier.
// No draw is made for it, so the map's stream is the one an unmarked battle would use.

import { HOODED_CLASSES } from './PortraitVariants.js';

/** His share of the garrison's head count (rounded up), the captain not counted among his. */
export const HIS_SHARE = 1 / 3;

/** The hooded class that stands in for a foot soldier's own, tier for tier. */
const STAND_INS = Object.freeze({
  Myrmidon: 'Soldier',
  Fighter: 'Soldier',
  Thief: 'Soldier',
  Zombie: 'Soldier',
  Duelist: 'Swordmaster',
  Trickster: 'Swordmaster',
  Berserker: 'Warrior',
  Revenant: 'Hero',
  'Battle Monk': 'Hero',
  Hunter: 'Sniper',
  Warlock: 'Sage',
});

/**
 * The class a garrison slot takes at his stop: `className`, or its stand-in while his share of
 * `total` is short.
 * @param {string} className the class the map drew
 * @param {Array<{ className: string, isBoss?: boolean }>} spawns the garrison so far
 * @param {number} total the garrison's head count
 */
export function classAtMarkedStop(className, spawns, total) {
  const his = spawns.filter((s) => !s.isBoss && HOODED_CLASSES.includes(s.className)).length;
  return his < Math.ceil(total * HIS_SHARE) ? STAND_INS[className] || className : className;
}
