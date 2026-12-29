// Pixels put right by hand on a finished trace: a head or a jaw redrawn after the portrait where
// the source drawing has the person wrong (owner, 2026-12-29: "Voss looks too old and too
// bearded relative to reference art"). Rows of letters are easier to read and to change than a
// second source picture, and the rest of the figure stays the drawing's own. Pure.
import { SLOT } from './slots.mjs';
import { rgbToLab } from './color.mjs';

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

/**
 * `sprite` with each patch laid over it. patch: { at: [x, y], rows: [string] } in the sprite's
 * own pixels; `colors` names each letter as 'slot #rrggbb'. A '.' keeps the pixel, a '_'
 * clears it.
 */
export function repaint(sprite, { colors, patches }) {
  const out = sprite.clone();
  for (const { at, rows } of patches)
    rows.forEach((row, j) =>
      [...row].forEach((c, i) => {
        const [x, y] = [at[0] + i, at[1] + j];
        if (c === '.') return;
        if (c === '_') return out.set(x, y, SLOT.empty, 0);
        const [slot, rgb] = (colors[c] || '').split(' ');
        if (!SLOT[slot]) throw new Error(`repaint: no colour for "${c}"`);
        out.set(x, y, SLOT[slot], 0, rgbToLab(hex(rgb)));
      }),
    );
  return out;
}
