import { rebuiltSpriteKey } from './RebuiltSprites.js';
import { tracedSpriteKey } from './TracedSprites.js';
import { battlefieldSpriteArtEnabled } from './battlefieldArtFlags.js';
import { lookOf } from '../engine/TakenNames.js';

const LORD_SPRITE_KEYS = {
  Edric: { base: 'lordedric', promoted: 'greatlordedric' },
};

// The wagon, drawn by tools/art/caravan/draw.mjs at the baked sprites' size and foot row; the
// `rebuilt-` name is what has BattleScene show it at 64 world px like them.
export const CARAVAN_SPRITE_KEY = 'rebuilt-merchant_caravan';
const CLASSIC_CARAVAN_KEY = 'merchant_caravan';

/** The key the wagon loads under: the plain one in the classic comparison (?spriteArt=classic). */
export function caravanSpriteKey(search) {
  return battlefieldSpriteArtEnabled(search) ? CARAVAN_SPRITE_KEY : CLASSIC_CARAVAN_KEY;
}

export function battleUnitSpriteKey(scene, battleUnit) {
  const unit = lookOf(battleUnit);
  if (unit.isCaravan) {
    const key = caravanSpriteKey();
    if (scene.textures.exists(key)) return key;
  }
  const traced = tracedSpriteKey(scene, unit);
  if (traced) return traced;
  const rebuilt = rebuiltSpriteKey(scene, unit);
  if (rebuilt) return rebuilt;
  const classKey = unit.className.toLowerCase().replace(/ /g, '_');
  if (unit.faction === 'enemy') {
    const defaultEnemySpriteKey = `enemy_${classKey}`;
    if (unit.isBoss && unit.name === 'The Emperor' && scene.textures?.exists?.('enemy_emperor')) {
      return 'enemy_emperor';
    }
    return defaultEnemySpriteKey;
  }
  // Lords with tier-specific sprites use the lookup table; others fall
  // through to the single name-keyed sprite, then the class sprite.
  if (unit.isLord) {
    const tierKeys = LORD_SPRITE_KEYS[unit.name];
    const tierKey = unit.tier === 'promoted' ? tierKeys?.promoted : tierKeys?.base;
    if (tierKey && scene.textures.exists(tierKey)) return tierKey;
    const lordKey = unit.name.toLowerCase();
    if (scene.textures.exists(lordKey)) return lordKey;
  }
  // NPCs use player sprites (same as non-lord player units)
  return classKey;
}
