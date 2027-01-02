// walkIn.js — someone who has just joined the battle walks to their tile from the map's edge
// (LastThreadBattle.js). The rules have put them on it already: only the picture walks, and a
// scene skipped on the way sets it down where they stand. Presentation only.

import { TILE_SIZE } from '../../utils/constants.js';
import { partsOf } from './takenBack.js';

const STEP_MS = 270;

/**
 * @param {object} scene  the battle
 * @param {object} unit  drawn on its own tile
 * @param {{ col: number, row: number }[]} way  from the edge to that tile
 * @param {{ skip: object, live: () => boolean }} o
 */
export async function walkIn(scene, unit, way, { skip, live }) {
  const parts = partsOf(unit);
  const home = parts.map((part) => ({ part, x: part.x, y: part.y, alpha: part.alpha ?? 1 }));
  const { graphic } = unit;
  if (!graphic || way.length < 2 || skip.skipped || scene._reduceMotion?.() || !scene.tweens)
    return;
  const end = scene.grid.gridToPixel(unit.col, unit.row);
  const by = way.map(({ col, row }) => {
    const { x, y } = scene.grid.gridToPixel(col, row);
    return { x: x - end.x, y: y - end.y, depth: 10 + row * 0.01 };
  });
  const depth = graphic.depth;
  const place = (at, alpha) => {
    for (const spot of home) {
      if (spot.part.active === false) continue;
      spot.part.x = spot.x + at.x;
      spot.part.y = spot.y + at.y;
      spot.part.setAlpha?.(spot.alpha * alpha);
    }
  };
  const settle = () => {
    place({ x: 0, y: 0 }, 1);
    graphic.setDepth?.(depth);
  };
  const reel = { at: 0 };
  const last = by.length - 1;
  place(by[0], 0);
  let tween;
  const ms = STEP_MS * last;
  try {
    await Promise.race([
      new Promise((resolve) => {
        tween = scene.tweens.add({
          targets: reel,
          at: last,
          duration: ms,
          ease: 'Linear',
          onUpdate: () => {
            if (!live() || skip.skipped) return;
            const i = Math.min(last - 1, Math.floor(reel.at));
            const t = reel.at - i;
            const [a, b] = [by[i], by[i + 1]];
            // A step lifts him a little: a walk, not a slide.
            const lift = Math.abs(Math.sin(reel.at * Math.PI * 2)) * 1.5;
            place({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - lift }, Math.min(1, reel.at * 1.6)); // prettier-ignore
            graphic.setDepth?.(Math.max(a.depth, b.depth));
          },
          onComplete: resolve,
        });
      }),
      skip.wait(ms + 600),
      skip.pressed,
    ]);
  } finally {
    tween?.stop?.();
    if (live()) settle();
  }
}

/** A unit whose tile has changed moves over to it from `from`; at once under Reduce motion. */
export function slideFrom(scene, unit, from, { live }) {
  const was = scene.grid.gridToPixel(...from);
  const now = scene.grid.gridToPixel(unit.col, unit.row);
  const parts = partsOf(unit);
  const starts = parts.map((part) => ({ part, x: part.x, y: part.y }));
  const at = (k) => {
    for (const { part, x, y } of starts)
      if (part.active !== false)
        Object.assign(part, { x: x + (now.x - was.x) * k, y: y + (now.y - was.y) * k });
  };
  const settle = () => live() && scene.updateUnitPosition(unit);
  if (scene._reduceMotion?.() || !scene.tweens) {
    settle();
    return Promise.resolve();
  }
  const reel = { k: 0 };
  const ms = STEP_MS * 1.6 * Math.max(1, Math.hypot(now.x - was.x, now.y - was.y) / TILE_SIZE);
  return Promise.race([
    new Promise((resolve) => {
      scene.tweens.add({
        targets: reel,
        k: 1,
        duration: ms,
        ease: 'Sine.easeInOut',
        onUpdate: () => live() && at(reel.k),
        onComplete: resolve,
      });
    }),
    new Promise((resolve) => setTimeout(resolve, ms + 800)),
  ]).then(settle);
}
