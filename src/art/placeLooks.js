// placeLooks — a named place's own look, laid over a battle map (pure data, no Phaser).
//
// A place look is presentation only. It swaps the terrain painter's biome, the mood, the
// weather and the way units meet the ground, and leaves the battle's own `biome` alone, so
// rules, map generation, music and saves never see it.
//
// MOCKUP: looks are off in play. A dev route asks for one with `?place=`:
//   ?place=on        the looks below where they belong (PLACE_LOOK_RULES)
//   ?place=autumn    one look on any map
import { devRoutesEnabled } from '../utils/devRoutes.js';

export const PLACE_LOOKS = Object.freeze({
  // The red forest of the opening film.
  autumn: Object.freeze({
    id: 'autumn',
    terrain: 'autumn',
    grade: 'crimson',
    light: 'crimson',
    weather: 'leaves',
    wash: Object.freeze({
      sun: 'tr',
      glow: '#6a4ce0',
      glowAlpha: 0.17,
      shade: '#2c0a34',
      shadeAlpha: 0.34,
    }),
  }),
  // The Lieutenant's mirror lake: black water holding a sunrise that is not in the sky.
  mirror: Object.freeze({
    id: 'mirror',
    terrain: 'mirror',
    grade: 'mirror',
    // The lake lights itself: no darkness layer, no torches.
    light: null,
    weather: 'none',
    wash: null,
    reflections: true,
  }),
});

/** Where each look would belong (pure). */
export const PLACE_LOOK_RULES = Object.freeze([
  Object.freeze({ look: 'mirror', setPiece: 'the_glass' }),
  Object.freeze({ look: 'autumn', templates: ['forest_ambush', 'hunters_woods'], acts: ['act3'] }),
]);

/** The look a battle map would take, or null (pure). */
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

/** The look of a live battle (null: the map as it is today). */
export function placeLookForScene(scene) {
  const asked = requestedPlace();
  if (!asked || asked === 'off') return null;
  if (PLACE_LOOKS[asked]) return PLACE_LOOKS[asked];
  return placeLookFor({
    templateId: scene?.battleConfig?.templateId,
    setPiece: scene?.battleParams?.setPiece,
    act: scene?.battleParams?.act,
  });
}
