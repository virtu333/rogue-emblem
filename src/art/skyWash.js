// skyWash — pure data for the low sun of a dawn or dusk battle (no Phaser).
//
// A low sun lights a map from one side: warm light pooling at the sun's corner, the far corner
// falling into cool shade. BattleLightLayer paints the slope once as the base of its light
// texture, so it costs nothing of its own. Each corner is a light, channel by channel: 1 is the
// ground's own brightness. The sun stands at the upper left at every hour, because that is where
// the painted trees, peaks and walls are lit from and why every shadow falls to the lower right.
// The corners are screen corners (as drawn), so a portrait board keeps its sun on the same side
// of the screen. Presentation only: no game state, no RNG.

export const SKY_WASH = Object.freeze({
  // Dawn: rose on the near side, the lavender left over from the night on the far one.
  dawn: Object.freeze({
    sun: 'tl',
    near: Object.freeze([1.38, 1.06, 1.16]),
    far: Object.freeze([0.76, 0.78, 1.18]),
  }),
  // Dusk: burnt orange where the sun goes down, the far side already deep violet.
  dusk: Object.freeze({
    sun: 'tl',
    near: Object.freeze([1.44, 1.12, 0.74]),
    far: Object.freeze([0.67, 0.57, 0.86]),
  }),
});

// Reduced mode keeps the slope (it is part of a texture already drawn), a little gentler.
export const SKY_WASH_REDUCED = 0.85;

const CORNERS = Object.freeze(['tl', 'tr', 'bl', 'br']);
const OPPOSITE = Object.freeze({ tl: 'br', tr: 'bl', bl: 'tr', br: 'tl' });

/** The wash a battle's hour takes, or null (pure). */
export function skyWashFor(timeOfDay) {
  return SKY_WASH[timeOfDay] || null;
}

/**
 * The light at each corner (pure), in Phaser's fillGradientStyle order: top-left, top-right,
 * bottom-left, bottom-right. The two corners beside the sun's are the exact middle of near and
 * far, so the slope is a plane and the quad's two triangles meet without a crease.
 * @returns {number[][] | null} four [r, g, b] lights
 */
export function skyWashCorners(wash, { reduced = false } = {}) {
  if (!wash || !CORNERS.includes(wash.sun)) return null;
  const share = reduced ? SKY_WASH_REDUCED : 1;
  const near = wash.near.map((v) => 1 + (v - 1) * share);
  const far = wash.far.map((v) => 1 + (v - 1) * share);
  const side = near.map((v, k) => (v + far[k]) / 2);
  return CORNERS.map((c) => (c === wash.sun ? near : c === OPPOSITE[wash.sun] ? far : side));
}
