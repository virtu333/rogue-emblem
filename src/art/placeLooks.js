// placeLooks — a named place's own look, laid over a battle map (pure data, no Phaser).
//
// Two places from the opening film: the Lieutenant's mirror lake (the Glass, wherever it is
// fought) and the red forest (Forest Ambush and Hunter's Woods in Act III, where he is first
// seen). A place look is presentation only. It swaps the terrain painter's biome, the mood,
// the weather and the way units meet the ground, and leaves the battle's own `biome` alone, so
// rules, map generation, music and saves never see it. Docs: docs/specs/place-looks.md.
//
// Dev: `?place=off` shows the map without its look, `?place=autumn|mirror` one look on any map.
import { villageKindOf, villageTileLine } from '../engine/VillageKinds.js';
import { devRoutesEnabled } from '../utils/devRoutes.js';

// Danger here darkens the tiles instead of reddening them: a red wash on red trees or on the
// lake's sunrise would hide both (DangerZoneOverlay).
const DANGER_FILL = '#12050f';

export const PLACE_LOOKS = Object.freeze({
  // The red forest. Its light is painted into the ground (terrain/tone.js), so it needs no
  // darkness layer and no sky wash: on a phone it draws like any map by day.
  autumn: Object.freeze({
    id: 'autumn',
    terrain: 'autumn',
    grade: 'crimson',
    weather: 'leaves',
    dangerFill: DANGER_FILL,
  }),
  // The mirror lake: black water holding a sunrise that is not in the sky. It lights itself.
  mirror: Object.freeze({
    id: 'mirror',
    terrain: 'mirror',
    grade: 'mirror',
    weather: 'none',
    dangerFill: DANGER_FILL,
    reflections: true,
    // What the player reads for a tile that looks like something else here (words only).
    terrainWords: Object.freeze({
      Floor: Object.freeze({ name: 'Still water', special: 'Shallow enough to walk on.' }),
    }),
  }),
});

/** Where each look belongs: a set piece anywhere, or map templates in the acts named. */
export const PLACE_LOOK_RULES = Object.freeze([
  Object.freeze({ look: 'mirror', setPiece: 'the_glass' }),
  Object.freeze({
    look: 'autumn',
    templates: Object.freeze(['forest_ambush', 'hunters_woods']),
    acts: Object.freeze(['act3']),
  }),
]);

/** The look a battle map takes, or null (pure). */
export function placeLookFor({ templateId = null, setPiece = null, act = null } = {}) {
  const piece = setPiece || String(templateId || '').replace(/^setpiece:/, '');
  for (const rule of PLACE_LOOK_RULES) {
    if (rule.setPiece && rule.setPiece === piece) return PLACE_LOOKS[rule.look];
    if (rule.templates?.includes(templateId) && rule.acts.includes(act))
      return PLACE_LOOKS[rule.look];
  }
  return null;
}

function requestedPlace() {
  if (!devRoutesEnabled()) return null;
  try {
    return new URLSearchParams(globalThis.location?.search || '').get('place');
  } catch {
    return null;
  }
}

/** The look of a live battle, or null. */
export function placeLookForScene(scene) {
  if (!scene?.battleConfig) return null;
  const asked = requestedPlace();
  if (asked === 'off') return null;
  if (Object.hasOwn(PLACE_LOOKS, asked || '')) return PLACE_LOOKS[asked];
  return placeLookFor({
    templateId: scene.battleConfig.templateId,
    setPiece: scene.battleParams?.setPiece,
    act: scene.battleParams?.act,
  });
}

/** A tile's terrain as the player reads it in this battle: its words only, never its rules. */
export function terrainAsSeen(scene, terrain) {
  // A village of some kind says who lives there and what they give (the map holds one village).
  const village = terrain?.name === 'Village' ? scene?.battleConfig?.villageTile : null;
  if (villageKindOf(village)) return { ...terrain, special: villageTileLine(village) };
  const words = placeLookForScene(scene)?.terrainWords?.[terrain?.name];
  return words ? { ...terrain, ...words } : terrain;
}
