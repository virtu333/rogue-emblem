// TracedSprites — the battlefield's unit sprites (default art; dev ?spriteArt=rebuilt
// shows the previous rebuilt set, ?spriteArt=classic the classic one).
//
// Baked by tools/art/sprite-trace (`node tools/art/sprite-trace/cli.mjs bake`, see
// docs/art-direction/sprites-v3): every class the battlefield can show (one sprite per
// portrait person of the class, enemy, corrupted enemy, NPC), the seven lords (base and
// promoted) and the named bosses, each as four frames (idle0..idle3, the map idle loop) at
// `density` art px per world px. The frames are trimmed and packed into a few atlas pages;
// each sprite registers as its own texture `traced-<key>` whose frames point into the shared
// page, so the whole roster costs the decoded pages (no per-sprite canvas) while every
// tile-centre, HP-bar, ring, acted-tint, history and rewind path keeps using a plain
// texture key. Frames carry their trim, so a sprite is still a square texture (128 px at
// D = 2, the Entity 256, the 2x2 Iron Guardian 192) shown at 64x64 (128x128, 96x96) world
// px with the feet on the rebuilt baseline (the big bodies on their own: lib/place.mjs). An
// attack's poses are cut from idle0 while a battle runs (unitPoses.js). A unit with no
// traced sprite falls back to the next-best traced key, then to the classic class sprite
// (BattleUnitVisuals).
import bakedManifest from './TracedSpriteManifest.json';
import { bossOfClass } from '../engine/BossClasses.js';
import { battlefieldTracedSpritesEnabled, TRACED_PREFIX } from './battlefieldArtFlags.js';
import { followSpriteSampling, sampleSprite } from './spriteSampling.js';
import { isPoseFrame, loadUnitPoses, releaseUnitPoses, warmUnitPoses } from './unitPoses.js';
import { releaseCritSheets, warmCritSheets } from './critSheets.js';
import { battleSpeed } from '../utils/combatTiming.js';
import { displayedPerson, portraitPeopleForClass, wearsHood } from '../engine/PortraitVariants.js';
import { wornOutfitFor } from './lordOutfitArt.js';

/**
 * Sprites cut from another sprite's frames (no pixels of their own, so a rebake keeps them):
 * `box` is [x, y, w, h] inside the source's trimmed frame, drawn standing on the foot row.
 * The Grasping Limb is the Entity's upper-left tentacle, eye and all.
 */
const CROPPED_SPRITES = {
  enemy_grasping_limb: { from: 'enemy_entity', box: [17, 9, 40, 71], size: 128, kind: 'infantry' },
};

function croppedSprites(baked) {
  const footRow = baked.footRow;
  const out = {};
  for (const [key, { from, box, size, kind }] of Object.entries(CROPPED_SPRITES)) {
    const src = baked.sprites[from];
    if (!src) continue;
    const [dx, dy, w, h] = box;
    out[key] = {
      page: src.page,
      x: src.x + dx,
      y: src.y + dy,
      w,
      h,
      step: src.step,
      ox: Math.round((size - w) / 2),
      oy: footRow - h,
      size,
      kind,
    };
  }
  return out;
}

const manifest = {
  ...bakedManifest,
  sprites: { ...bakedManifest.sprites, ...croppedSprites(bakedManifest) },
};

export { TRACED_PREFIX };
const PAGE_PREFIX = 'traced-page-';
const IDLE_MS = 260;
/** The pose sets readied under reduced motion. */
const STILL_SETS = ['side'];
/** Idle loop frames, all the atlas holds (an attack's poses: unitPoses.js). */
export const IDLE_FRAMES = manifest.frames;

export function tracedSpritesEnabled(search) {
  return battlefieldTracedSpritesEnabled(search);
}

export const classKey = (name) =>
  String(name || '')
    .toLowerCase()
    .replace(/ /g, '_');

/** Key of a person's sprite in a class (`<class>-<person>`, e.g. `fighter-fighter_d`). */
export const personSpriteKey = (cls, person) => `${classKey(cls)}-${person}`;

/**
 * A generic player-side unit's sprite: the person its portrait shows inside the person's
 * own line (after a cross-line reclass the portrait keeps its own face and the sprite is a
 * same-gender counterpart) (PortraitVariants.displayedPerson: the stored person, the preview fallback, or the
 * reclass counterpart), in its class. Falls back to the class's own sprite (enemy-only
 * creatures a reclass seal can reach), then to any baked person of the class.
 */
function playerClassKey(unit, cls, has) {
  const person = displayedPerson(unit);
  if (person && has(`${cls}-${person}`)) return `${cls}-${person}`;
  if (has(cls)) return cls;
  for (const p of portraitPeopleForClass(unit.className))
    if (has(`${cls}-${p}`)) return `${cls}-${p}`;
  return null;
}

/** A named lord's sprite for their tier (in the worn outfit, once they are in the army), or null. */
function lordKeyFor(unit, has) {
  if (!unit.isLord) return null;
  const base = `lord_${classKey(unit.name)}`;
  // The Wardrobe: the worn outfit's figure, promoted first once promoted.
  const outfit = wornOutfitFor(unit);
  if (outfit) {
    if (unit.tier === 'promoted' && has(`${base}_promoted__${outfit}`))
      return `${base}_promoted__${outfit}`;
    if (has(`${base}__${outfit}`)) return `${base}__${outfit}`;
  }
  if (unit.tier === 'promoted' && has(`${base}_promoted`)) return `${base}_promoted`;
  return has(base) ? base : null;
}

/**
 * An NPC's person sprite in verdigris: `npc_<class>-<person>`, derived at runtime from the
 * person's player sprite by the manifest's colour swap (npcTexture), so a recruit keeps
 * the same figure when it joins. Not baked (the atlas would grow by a third).
 */
export const isDerivedNpcKey = (key, sprites = manifest.sprites) =>
  typeof key === 'string' &&
  key.startsWith('npc_') &&
  !Object.prototype.hasOwnProperty.call(sprites, key) &&
  Object.prototype.hasOwnProperty.call(sprites, key.slice(4));

/**
 * Pure: which baked sprite a unit uses, or null. Named bosses use their own art; enemies
 * with affixes read as corrupted, hooded ones wear their hood; lords use their own sprite per
 * tier, also while they wait to be recruited; every other player-side unit (recruits, NPCs)
 * wears the sprite of the person its portrait shows, NPCs in verdigris. Every step falls back
 * to the closest traced sprite the manifest has before giving up.
 */
export function tracedKeyFor(
  unit,
  sprites = manifest.sprites,
  { npcSwap = manifest.npcSwap } = {},
) {
  if (!unit) return null;
  const cls = classKey(unit.className);
  const has = (k) => Object.prototype.hasOwnProperty.call(sprites, k);
  // A class one boss holds has no art of its own: whoever shows it wears his (its Compendium page).
  const holder = bossOfClass(unit.className);
  if (holder && !unit.isLord && !unit.specialCharId && has(`boss_${classKey(holder)}`))
    return `boss_${classKey(holder)}`;
  if (unit.faction === 'enemy') {
    if (unit.isBoss) {
      const boss = `boss_${classKey(unit.name)}`;
      if (has(boss)) return boss;
    }
    // A hooded soldier's sprite is its face's (corrupted ones keep the violet).
    const hood = wearsHood(unit) && unit.portraitVariant;
    if (unit.affixes?.length) {
      if (hood && has(`${hood}-corrupt`)) return `${hood}-corrupt`;
      if (has(`enemy_${cls}-corrupt`)) return `enemy_${cls}-corrupt`;
    }
    if (hood && has(hood)) return hood;
    return has(`enemy_${cls}`) ? `enemy_${cls}` : null;
  }
  if (unit.faction === 'npc') {
    // A lord waiting to be recruited is already that lord (no class or person has their art).
    const lord = lordKeyFor(unit, has);
    if (lord) return lord;
    const person = displayedPerson(unit);
    const own = person && `npc_${cls}-${person}`;
    if (own && (has(own) || (npcSwap?.length && has(own.slice(4))))) return own;
    if (has(`npc_${cls}`)) return `npc_${cls}`;
    return playerClassKey(unit, cls, has);
  }
  const special = unit.specialCharId ? `special_${unit.specialCharId}` : null;
  if (special && has(special)) return special;
  const lord = lordKeyFor(unit, has);
  if (lord) return lord;
  return playerClassKey(unit, cls, has);
}

export function preloadTracedSprites(scene) {
  if (!tracedSpritesEnabled()) return;
  manifest.pages.forEach((file, i) => {
    if (!scene.textures.exists(PAGE_PREFIX + i))
      scene.load.image(PAGE_PREFIX + i, `${import.meta.env.BASE_URL}assets/sprites/traced/${file}`);
  });
}

/**
 * Destroy a sprite texture without destroying the page it borrows (Texture#destroy
 * would destroy every source, i.e. the shared page's GL texture). Sources after the first
 * are the texture's own (unitPoses.js) and go with it.
 */
function releaseSharedSource() {
  this.source = this.source.slice(1);
  Object.getPrototypeOf(this).destroy.call(this);
}

/**
 * Register `traced-<key>` textures with named, trimmed frames on the loaded pages. No
 * pixels are copied: each texture's only source is its page's TextureSource.
 */
export function prepareTracedSprites(scene) {
  if (!tracedSpritesEnabled()) return 0;
  let made = 0;
  manifest.pages.forEach((_, i) => {
    if (scene.textures.exists(PAGE_PREFIX + i)) sampleSprite(scene.textures.get(PAGE_PREFIX + i));
  });
  for (const [key, e] of Object.entries(manifest.sprites)) {
    const target = TRACED_PREFIX + key;
    const pageKey = PAGE_PREFIX + e.page;
    if (scene.textures.exists(target) || !scene.textures.exists(pageKey)) continue;
    const source = scene.textures.get(pageKey).source[0];
    const texture = scene.textures.create(target, [], e.size, e.size);
    if (!texture) continue;
    texture.source.push(source);
    texture.destroy = releaseSharedSource;
    // `__BASE` (what getSourceImage() and frame-less lookups resolve) is the rest pose;
    // the first named frame then becomes the texture's default frame, as for any atlas
    ['__BASE', ...manifest.frames].forEach((name, i) => {
      const col = Math.max(0, i - 1);
      const frame = texture.add(name, 0, e.x + col * e.step, e.y, e.w, e.h);
      frame?.setTrim(e.size, e.size, e.ox, e.oy, e.w, e.h);
    });
    made++;
  }
  return made;
}

export function tracedSpriteKey(scene, unit) {
  if (!tracedSpritesEnabled()) return null;
  const key = tracedKeyFor(unit);
  if (!key) return null;
  if (isDerivedNpcKey(key)) {
    if (npcTexture(scene, key)) return TRACED_PREFIX + key;
    // no canvas (headless) or no page yet: the class's baked NPC, else the person as is
    const cls = classKey(unit.className);
    for (const k of [`npc_${cls}`, key.slice(4)])
      if (scene.textures.exists(TRACED_PREFIX + k)) return TRACED_PREFIX + k;
    return null;
  }
  const texture = TRACED_PREFIX + key;
  return scene.textures.exists(texture) ? texture : null;
}

/**
 * A recorded texture key (battle history, rewind) that may name a runtime NPC person:
 * create it if needed so a replay after a reload shows the same figure. True when the
 * texture exists afterwards.
 */
export function ensureTracedTexture(scene, textureKey) {
  if (!textureKey || !scene?.textures) return false;
  if (scene.textures.exists(textureKey)) return true;
  const key = textureKey.startsWith(TRACED_PREFIX) ? textureKey.slice(TRACED_PREFIX.length) : null;
  return Boolean(key && tracedSpritesEnabled() && isDerivedNpcKey(key) && npcTexture(scene, key));
}

/**
 * The texture a saved sprite key should draw with now. Rewind history saved
 * before sprites followed the portrait person names the old seeded
 * identities (`traced-fighter-2`), which no longer exist: those draw as a
 * person of the same class instead of a blank placeholder. Returns null when
 * nothing fits (the caller draws its placeholder).
 */
export function resolveSavedSpriteKey(scene, textureKey, sprites = manifest.sprites) {
  if (!textureKey || !scene?.textures) return null;
  if (ensureTracedTexture(scene, textureKey)) return textureKey;
  const legacy = /^traced-([a-z_]+)-\d+$/.exec(textureKey);
  if (!legacy) return null;
  const person = Object.keys(sprites).find((k) => k.startsWith(`${legacy[1]}-`));
  const key = person && TRACED_PREFIX + person;
  return key && scene.textures.exists(key) ? key : null;
}

const hex6 = (rgb) => (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];

/** The manifest's player -> NPC colour swap as a Map of packed RGB. */
let swapMap = null;
export function npcSwapMap(table = manifest.npcSwap) {
  if (table === manifest.npcSwap && swapMap) return swapMap;
  const map = new Map((table || []).map(([from, to]) => [parseInt(from, 16), parseInt(to, 16)]));
  if (table === manifest.npcSwap) swapMap = map;
  return map;
}

/** Recolour RGBA pixels in place through a swap map (opaque pixels only). Pure. */
export function swapPixels(data, map) {
  let changed = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const to = map.get(hex6([data[i], data[i + 1], data[i + 2]]));
    if (to === undefined) continue;
    data[i] = to >> 16;
    data[i + 1] = (to >> 8) & 255;
    data[i + 2] = to & 255;
    changed++;
  }
  return changed;
}

/**
 * Create (once) the verdigris texture of a derived NPC key from its player sprite's
 * frames on the atlas page: one small canvas per NPC person shown (a battle has a few).
 * Returns false when it cannot (no DOM canvas, the page is not loaded).
 */
export function npcTexture(scene, key) {
  const target = TRACED_PREFIX + key;
  if (scene?.textures?.exists?.(target)) return true;
  const e = manifest.sprites[key.slice(4)];
  if (!e || typeof document === 'undefined') return false;
  const page = scene.textures.exists(PAGE_PREFIX + e.page)
    ? scene.textures.get(PAGE_PREFIX + e.page).getSourceImage?.()
    : null;
  if (!page) return false;
  try {
    const n = manifest.frames.length;
    const canvas = document.createElement('canvas');
    canvas.width = (n - 1) * e.step + e.w;
    canvas.height = e.h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;
    ctx.drawImage(page, e.x, e.y, canvas.width, e.h, 0, 0, canvas.width, e.h);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    swapPixels(pixels.data, npcSwapMap());
    ctx.putImageData(pixels, 0, 0);
    const texture = scene.textures.create(target, canvas, canvas.width, canvas.height);
    if (!texture) return false;
    sampleSprite(texture);
    ['__BASE', ...manifest.frames].forEach((name, i) => {
      const col = Math.max(0, i - 1);
      texture
        .add(name, 0, col * e.step, 0, e.w, e.h)
        ?.setTrim(e.size, e.size, e.ox, e.oy, e.w, e.h);
    });
    return true;
  } catch {
    return false; // presentation only: the fallback sprite is used
  }
}

/** Idle frame for a time (ms); pure so the cadence is testable. Units are phase-offset by column. */
export function idleFrameAt(time, phase = 0) {
  return IDLE_FRAMES[Math.floor(time / IDLE_MS + phase) % IDLE_FRAMES.length];
}

/**
 * Slow map-tempo idle for every traced unit graphic in a battle scene. Reduced motion
 * (the scene's own setting) holds the rest frame. Between frames it readies the units'
 * attack poses, and it keeps their pixels hard-edged where the canvas has room for them
 * (spriteSampling.js). Returns a stop function.
 */
export function startTracedIdle(scene) {
  if (!tracedSpritesEnabled() || !scene?.time?.addEvent) return () => {};
  const event = scene.time.addEvent({
    delay: IDLE_MS,
    loop: true,
    callback: () => {
      const still = scene._reduceMotion?.();
      const units = [
        ...(scene.playerUnits || []),
        ...(scene.enemyUnits || []),
        ...(scene.npcUnits || []),
      ];
      for (const u of units) {
        const g = u?.graphic;
        if (!g?.texture?.key?.startsWith(TRACED_PREFIX) || !g.setFrame) continue;
        // a unit mid-attack is left alone: an attack frame is showing, or the combat
        // choreography holds a pose on it (CombatFxController.setPose sets `_fxPose` for
        // the whole strike, including the beat before it paints the pose frame); so is a
        // unit on the march, whose frames the walk cycle runs (WalkCycleController sets
        // `_walkCycle` for the move and puts the rest frame back when it ends)
        if (g._fxPose || g._walkCycle || isPoseFrame(g.frame?.name) || g.data?.get?.('tracedPose'))
          continue;
        const frame = still ? IDLE_FRAMES[0] : idleFrameAt(scene.time.now, (u.col || 0) % 4);
        if (g.frame?.name !== frame) g.setFrame(frame, false, false);
      }
      loadUnitPoses();
      // reduced motion shows the blow as one still pose, and no hurt, duck or guard
      warmUnitPoses(units, still ? STILL_SETS : undefined);
      // the crits drawn for a class or a lord, where they will be played (CritMoves)
      if (!still && battleSpeed(scene) === 'normal' && scene._effectsQuality?.() !== 'low')
        warmCritSheets(units);
    },
  });
  const stopSampling = followSpriteSampling(scene, manifest.density);
  const stop = () => {
    event.remove(false);
    stopSampling();
    releaseUnitPoses();
    releaseCritSheets();
  };
  scene.events?.once?.('shutdown', stop);
  return stop;
}

export const TRACED_MANIFEST = manifest;
