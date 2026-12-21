// hpBarModel.js — the shapes and timing of a unit's map HP bar (pure, no Phaser).
//
// BattleScene owns two plain rectangles per unit (back and fill) that every mover, tween
// and restore already carries. HpBarDressing.js reads them each frame and draws what makes
// them readable: an inked case, a lit top edge, and the chunk a blow just took, which stays
// pale for a beat and then drains away.

export const HP_BAR_STYLE = Object.freeze({
  ink: 0x07060b,
  inkAlpha: 0.92,
  lost: 0xfff0bd, // the chunk as it is taken
  drain: 0xf3cb6c, // and as it drains
  gleam: 0xffffff,
  gleamAlpha: 0.38,
  holdMs: 300,
  drainMs: 420,
});

/** A bar with nothing lost: `shown` is the ratio the fill last had. */
export function freshTrail(ratio) {
  return { shown: ratio, from: ratio, at: 0, draining: false };
}

/**
 * Follow the fill. A drop leaves a trail from where the bar stood (a second blow inside
 * the first one's beat adds to it and starts the beat again); a rise or a refill clears it.
 * @returns {{ trail: object, lostTo: number, hot: boolean }} `lostTo` is the ratio the lost
 *   chunk still reaches (equal to `ratio` when there is none); `hot` while it holds still
 */
export function followTrail(trail, ratio, now, style = HP_BAR_STYLE) {
  let next = trail;
  if (ratio < trail.shown - 1e-4) {
    const reach = trail.draining ? trailReach(trail, now, style) : trail.shown;
    next = { shown: ratio, from: Math.max(reach, ratio), at: now, draining: true };
  } else if (ratio > trail.shown + 1e-4) {
    next = freshTrail(ratio);
  }
  if (!next.draining) return { trail: next, lostTo: ratio, hot: false };
  const lostTo = trailReach(next, now, style);
  if (lostTo <= ratio + 1e-4) return { trail: freshTrail(ratio), lostTo: ratio, hot: false };
  return { trail: next, lostTo, hot: now - next.at < style.holdMs };
}

function trailReach({ shown, from, at }, now, style) {
  const t = Math.min(1, Math.max(0, (now - at - style.holdMs) / style.drainMs));
  return shown + (from - shown) * (1 - t * t);
}

/**
 * Rectangles for one bar, as [x, y, w, h] in world pixels. `bar` is the back rectangle's
 * box; `ratio` the fill's share of it.
 */
export function planHpBar(bar, ratio, lostTo) {
  const x = Math.round(bar.x);
  const y = Math.round(bar.y);
  const w = Math.round(bar.width);
  const h = Math.round(bar.height);
  const fill = Math.round(w * Math.max(0, Math.min(1, ratio)));
  const lost = Math.round(w * Math.max(0, Math.min(1, lostTo)));
  return {
    // The case: corners left out, so it reads as a drawn capsule and not a slab.
    ink: [
      [x, y - 1, w, h + 2],
      [x - 1, y, w + 2, h],
    ],
    gleam: fill > 0 ? [[x, y, fill, 1]] : [],
    lost: lost > fill ? [[x + fill, y, lost - fill, h]] : [],
  };
}
