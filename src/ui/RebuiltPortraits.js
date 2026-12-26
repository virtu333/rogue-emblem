import manifest from './RebuiltPortraitManifest.json';
import { legacyKeyAliasesRebuilt, portraitIdForUnit, rebuiltPortraitUrl } from './portraitArt.js';
// Registers the lazy variant texture loader used by portraitCanvasFrame.
import './portraitTextures.js';

const normalize = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/ /g, '_');

// Loads each character's 192px PC-98 render under its rebuilt key (canvas and
// texture-backed DOM paths read it).
export function preloadRebuiltPortraits(scene) {
  for (const id of Object.keys(manifest)) {
    const key = `rebuilt-portrait-${id}`;
    if (scene.textures.exists(key)) continue;
    scene.load.image(key, rebuiltPortraitUrl(id));
    // The legacy key for the same character shows the same render.
    if (legacyKeyAliasesRebuilt(id))
      scene.load.once(`filecomplete-image-${key}`, () => aliasLegacyPortrait(scene, id));
  }
}

/** Register `portrait_<id>` as an alias of the loaded `rebuilt-portrait-<id>`. */
export function aliasLegacyPortrait(scene, id) {
  const legacy = `portrait_${id}`;
  const key = `rebuilt-portrait-${id}`;
  if (scene.textures.exists(legacy) || !scene.textures.exists(key)) return;
  const source = scene.textures.get(key).getSourceImage?.();
  if (source) scene.textures.addImage(legacy, source);
}

/**
 * The portrait texture key for a unit (canvas and texture-backed paths; DOM
 * paths map it back to a portrait id): the key of the portrait id from the one
 * resolver (`portraitIdForUnit`, variant faces included); a variant has no
 * preloaded texture, and portraitCanvasFrame loads it lazily.
 */
export function unitPortraitKey(scene, unit, gameData = scene?.gameData || {}) {
  if (!unit) return null;
  const id = portraitIdForUnit(unit, gameData);
  if (!id) return null;
  const rebuiltKey = `rebuilt-portrait-${id}`;
  return manifest[id] && scene?.textures?.exists?.(rebuiltKey) ? rebuiltKey : `portrait_${id}`;
}

// Story keys remain stable in data; presentation resolves approved art at runtime.
export function dialoguePortraitKey(scene, name, legacyKey) {
  if (!legacyKey) return null;
  const roster = scene.runManager?.roster || [];
  const units = [...roster, ...(scene.playerUnits || []), ...(scene.enemyUnits || [])];
  const unit = units.find((unit) => normalize(unit.name) === normalize(name));
  // A unit on the field or in the army speaks with its own face.
  if (unit) return unitPortraitKey(scene, unit) || legacyKey;
  const id = String(legacyKey).replace(/^portrait_/, '');
  const candidates = [id, `boss_${normalize(name)}`, `lord_${normalize(name)}`];
  for (const candidate of candidates) {
    const key = `rebuilt-portrait-${candidate}`;
    if (manifest[candidate] && scene.textures?.exists?.(key)) return key;
  }
  return legacyKey;
}
