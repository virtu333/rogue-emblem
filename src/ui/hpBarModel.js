// hpBarModel.js — the shapes and timing of a unit's map HP bar (pure, no Phaser).
//
// BattleScene owns two plain rectangles per unit (back and fill) that every mover, tween
// and restore already carries. HpBarDressing.js reads them each frame and draws what makes
// them readable: an inked case, a lit top edge, and the chunk a blow just took, which stays
// pale for a beat and then drains away.

import { displayFootprint } from '../utils/boardOrientation.js';
import { footprintSize } from '../engine/EntitySystem.js';
import { UI_HEX } from '../utils/uiStyles.js';

export const HP_BAR_STYLE = Object.freeze({
  ink: 0x07060b,
  inkAlpha: 0.92,
  lost: 0xfff0bd, // the chunk as it is taken
  drain: 0xf3cb6c, // and as it drains
  gain: UI_HEX.hpGain, // what a heal gives back: lit as it lands, and while it is planned
  gleam: 0xffffff,
  gleamAlpha: 0.38,
  holdMs: 300,
  drainMs: 420,
});

/**
 * The units with someone drawn on the tile right below them, whose head their bar would
 * cover. Tiles are the board's as it is drawn (an upright phone's is turned). A unit the
 * player cannot see never counts.
 */
export function unitsWithHeadBelow(units, board = null) {
  const drawn = units
    .filter((u) => u && isDrawn(u.graphic))
    .map((unit) => {
      const { width: size } = footprintSize(unit);
      return { unit, size, ...displayFootprint(board, unit.col, unit.row, size) };
    });
  const taken = new Set();
  for (const { col, row, size } of drawn)
    for (let i = 0; i < size; i++) taken.add(cellKey(col + i, row)); // its top edge
  const out = new Set();
  for (const { unit, col, row, size } of drawn)
    for (let i = 0; i < size; i++) if (taken.has(cellKey(col + i, row + size))) out.add(unit);
  return out;
}

const cellKey = (col, row) => row * 1000 + col;
const isDrawn = (graphic) =>
  Boolean(graphic) && graphic.visible !== false && (graphic.alpha ?? 1) > 0.02;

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

// A bar that fills by itself (a Revival Stone's refill) rises a little every frame.
const REFILL_GAP_MS = 120;

/** A bar with nothing just healed. */
export function freshGain(ratio) {
  return { shown: ratio, from: ratio, at: 0, rising: false, refill: false };
}

/**
 * Follow a heal. A rise lights the part it gave back, which holds for a beat and then
 * settles into the bar from its old end; a second heal inside the beat adds to it. A blow
 * drops it, and a bar that refills from empty is an animation of its own and lights nothing.
 * @returns {{ gain: object, gainFrom: number }} `gainFrom` is the ratio the lit part starts
 *   at (equal to `ratio` when there is none)
 */
export function followGain(gain, ratio, now, style = HP_BAR_STYLE) {
  let next = gain;
  if (ratio > gain.shown + 1e-4) {
    const refill = gain.shown <= 1e-4 || (gain.refill && now - gain.at < REFILL_GAP_MS);
    const from = gain.rising ? gainStart(gain, now, style) : gain.shown;
    next = { shown: ratio, from, at: now, rising: !refill, refill };
  } else if (ratio < gain.shown - 1e-4) {
    next = freshGain(ratio);
  }
  if (!next.rising) return { gain: next, gainFrom: ratio };
  const gainFrom = gainStart(next, now, style);
  if (gainFrom >= ratio - 1e-4) return { gain: freshGain(ratio), gainFrom: ratio };
  return { gain: next, gainFrom };
}

function gainStart({ shown, from, at }, now, style) {
  const t = Math.min(1, Math.max(0, (now - at - style.holdMs) / style.drainMs));
  return from + (shown - from) * t * t;
}

/**
 * Rectangles for one bar, as [x, y, w, h] in world pixels. `bar` is the back rectangle's
 * box; `ratio` the fill's share of it. `gainFrom` lights the end of the fill a heal just gave
 * back, `healTo` the empty part a planned heal would fill.
 */
export function planHpBar(bar, ratio, lostTo, { gainFrom = ratio, healTo = ratio } = {}) {
  const x = Math.round(bar.x);
  const y = Math.round(bar.y);
  const w = Math.round(bar.width);
  const h = Math.round(bar.height);
  const fill = Math.round(w * Math.max(0, Math.min(1, ratio)));
  const lost = Math.round(w * Math.max(0, Math.min(1, lostTo)));
  const gained = Math.round(w * Math.max(0, Math.min(1, gainFrom)));
  const healed = Math.round(w * Math.max(0, Math.min(1, healTo)));
  return {
    // The case: corners left out, so it reads as a drawn capsule and not a slab.
    ink: [
      [x, y - 1, w, h + 2],
      [x - 1, y, w + 2, h],
    ],
    gleam: fill > 0 ? [[x, y, fill, 1]] : [],
    lost: lost > fill ? [[x + fill, y, lost - fill, h]] : [],
    gain: [
      ...(gained < fill ? [[x + gained, y, fill - gained, h]] : []),
      ...(healed > fill ? [[x + fill, y, healed - fill, h]] : []),
    ],
  };
}
