// A finished sprite in other clothes: the same drawing, pixel for pixel, with each material's
// colours moved along a ramp of the outfit's (owner, 2026-12-29: "Is it feasible to just recolor
// the existing edric sprite"). Materials are told by colour, not by slot: a slot guess that no
// one sees on the original (a cream hem filed as skin) would show here. Pure.
import { SLOT } from './slots.mjs';
import { rgbToLab } from './color.mjs';

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const within = (v, [lo, hi]) => v >= lo && v <= hi;
const inBox = (x, y, [x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

/** The ramp's colour for lightness `L`, between the two stops around it (Lab). */
function along(stops, L) {
  let k = 0;
  while (k < stops.length - 2 && stops[k + 1][0] < L) k++;
  const [[l0, c0], [l1, c1]] = [stops[k], stops[k + 1]];
  const t = Math.max(0, Math.min(1, (L - l0) / (l1 - l0)));
  return c0.map((v, i) => v + (c1[i] - v) * t);
}

/**
 * `sprite` with the first matching rule applied to each pixel. rule:
 *   L, a, b    [low, high] the pixel's own colour lies in (Lab; left out = any)
 *   box, not   [x0, y0, x1, y1] it lies in / a list of boxes it does not
 *   slot       the slot it takes, where the new colour is another material's
 *   ramp       [[lightness in the drawing, '#rrggbb'], ...]; left out = the colour stays
 */
export function recolour(sprite, rules) {
  const ready = rules.map((r) => ({
    ...r,
    stops: r.ramp?.map(([L, c]) => [L, rgbToLab(hex(c))]),
  }));
  const out = sprite.clone();
  for (let y = 0; y < sprite.h; y++)
    for (let x = 0; x < sprite.w; x++) {
      const lab = sprite.at(x, y) && sprite.labAt(x, y);
      if (!lab) continue;
      const rule = ready.find(
        (r) =>
          ['L', 'a', 'b'].every((k, i) => !r[k] || within(lab[i], r[k])) &&
          (!r.box || inBox(x, y, r.box)) &&
          !r.not?.some((b) => inBox(x, y, b)),
      );
      if (!rule?.stops) continue;
      const slot = rule.slot ? SLOT[rule.slot] : sprite.at(x, y);
      out.set(x, y, slot, sprite.shadeAt?.(x, y) ?? 0, along(rule.stops, lab[0]));
    }
  return out;
}
