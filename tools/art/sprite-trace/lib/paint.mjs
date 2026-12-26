// Paint: every pixel of the rest pose gets its colour once, from the drawing itself.
//
// A tracer that repaints a figure in five flat steps per material turns soft folds into
// blotches, and any pixel put in the wrong material into a stray speck. Here a pixel keeps
// the drawing's own colour; only the materials a sprite really changes are recoloured (the
// faction's cloth, a recruit's hair and skin, the empire's iron), and those keep the
// drawing's own light and shade: its lightness is moved to where the new ramp sits, with its
// contrast held close to what was drawn. Pure.
import { OWN } from './indexed.mjs';
import { rampLab, toneOf, shadeAtL, lightnessAt, snapTone } from './ramps.mjs';
import { labToRgb, rgbToLab } from './color.mjs';

const median = (v) => v.sort((a, b) => a - b)[v.length >> 1];

/**
 * paint(sprite, { ramps, swaps }) -> { sprite, paint: { rgb, tone } }.
 *   ramps   the figure's own ramps by slot (what a pixel without a colour of its own shows)
 *   swaps   { [slot]: { ramp, axis, centre, pull, gain } }: the target ramp; the ramp its
 *           lightness is read along (default itself); the shade its middle tone sits on; how
 *           far the figure's own middle tone is pulled there (0..1); contrast against the
 *           drawing's; `free` takes only the ramp's hue and lets the light run past its
 *           ends (steel keeps its glints); `dull` only dims the drawing's own colour ([light, chroma]);
 *           `like` is the material's middle colour (Lab) in this drawing and
 *           `near` the distances from it over which the recolour fades out, so a cream trim
 *           filed as skin stays cream
 * The returned sprite's shades name their rest pixel (lib/indexed.mjs OWN).
 */
export function paint(sprite, { ramps, swaps = {} }) {
  const n = sprite.w * sprite.h;
  const labs = new Array(n).fill(null);
  const bySlot = {};
  for (let i = 0; i < n; i++) {
    const s = sprite.slot[i];
    if (!s) continue;
    let lab = null;
    if (sprite.lab && Number.isFinite(sprite.lab[i * 3]))
      lab = [sprite.lab[i * 3], sprite.lab[i * 3 + 1], sprite.lab[i * 3 + 2]];
    else if (ramps[s]) lab = rgbToLab(toneOf(ramps[s], sprite.shade[i]));
    labs[i] = lab;
    if (lab) (bySlot[s] ||= []).push(lab[0]);
  }
  const maps = {};
  for (const [s, swap] of Object.entries(swaps)) {
    if (!bySlot[s]) continue;
    const near = swap.near && swap.like;
    const Ls = rampLab(swap.axis || swap.ramp).map((c) => c[0]);
    const mid = swap.like ? swap.like[0] : median(bySlot[s]);
    const goal = lightnessAt(Ls, swap.centre ?? 2);
    maps[s] = {
      ramp: swap.ramp,
      // 1 for the material's own colour, falling to 0 for a pixel that only shares its label
      weight: (lab) => {
        // black folds and lines inside a coloured cloth stay black
        if (swap.chroma) return Math.hypot(lab[1], lab[2]) >= swap.chroma ? 1 : 0;
        if (!near) return 1;
        const d = Math.hypot((lab[1] - swap.like[1]) * 1.5, lab[2] - swap.like[2]);
        return Math.max(0, Math.min(1, (swap.near[1] - d) / (swap.near[1] - swap.near[0])));
      },
      dull: swap.dull,
      free: swap.free,
      light: (L) => mid + (goal - mid) * (swap.pull ?? 1) + (L - mid) * (swap.gain ?? 1),
      shade: (L) => snapTone(shadeAtL(Ls, maps[s].light(L))),
    };
  }
  const own = Object.fromEntries(
    Object.entries(ramps).map(([s, r]) => [s, rampLab(r).map((c) => c[0])]),
  );
  const out = sprite.clone();
  out.lab = null;
  const rgb = [];
  const tone = [];
  for (let i = 0; i < n; i++) {
    const s = sprite.slot[i];
    if (!s || !labs[i]) continue;
    const map = maps[s];
    const shade = map ? map.shade(labs[i][0]) : snapTone(own[s] ? shadeAtL(own[s], labs[i][0]) : 0);
    out.shade[i] = OWN * (rgb.length + 1) + shade;
    const k = map ? map.weight(labs[i]) : 0;
    if (map?.dull) {
      const [l, c] = map.dull;
      rgb.push(labToRgb([labs[i][0] * l, labs[i][1] * c, labs[i][2] * c]));
    } else if (k && map.free) {
      const [, a, b] = rgbToLab(toneOf(map.ramp, shade));
      const to = [Math.max(2, Math.min(96, map.light(labs[i][0]))), a, b];
      rgb.push(labToRgb(labs[i].map((v, c) => v + (to[c] - v) * k)));
    } else if (k === 1) rgb.push(toneOf(map.ramp, shade));
    else if (!k) rgb.push(labToRgb(labs[i]));
    else {
      const to = rgbToLab(toneOf(map.ramp, shade));
      rgb.push(labToRgb(labs[i].map((v, c) => v + (to[c] - v) * k)));
    }
    tone.push(shade);
  }
  return { sprite: out, paint: { rgb, tone } };
}
