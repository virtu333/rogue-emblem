// Service icons: what a church or sanctuary does, drawn for its card (src/ui/serviceCards.js).
//
// A service is not an item, so it takes no cell of the item atlas (which is full). Each is one
// 32 px picture, the size the cards show it at, built into src/ui/serviceIcons.json as a data
// URI: a few hundred bytes, so it needs no request of its own. The art says what the service
// gives, never an item the player could own (Heal all wore the Mend staff until Dec 2026) and
// never a red cross, whose emblem is protected.
import { renderIcon } from './pixelIcon.mjs';
import { MATERIALS } from './palette.mjs';
import { encodeIndexed } from './png.mjs';

export const SERVICE_ICON_SIZE = 32;

/** A heart of half-width `s` centred on (cx, cy): the classic parametric curve. */
function heart(cx, cy, s, steps = 60) {
  const pts = Array.from({ length: steps }, (_, i) => {
    const t = (i / steps) * 2 * Math.PI;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return [cx + (x / 16) * s, cy - (y / 16) * s];
  });
  return { kind: 'poly', pts };
}

/** Whole pixels of light at a fixed ramp level (at 32 px a design unit is a pixel). */
const light = (x, y, w, h, level) => ({
  shape: { kind: 'rect', x, y, w, h },
  mat: 'gilt',
  level,
  casts: false,
  noRim: true,
  keepOrphans: true,
  inkOutline: true,
});
const mirrored = (x, y, w, h, level) => [
  light(x, y, w, h, level),
  light(32 - x - w, y, w, h, level),
];

/** Heal all: a full heart, with the light of the altar all round it. */
function healAll() {
  return {
    parts: [
      light(15, 1, 2, 3, 4),
      light(15, 28, 2, 3, 2),
      ...mirrored(1, 14, 3, 2, 3),
      // the slanted rays, two steps each: brighter above, where the light falls from
      ...mirrored(8, 3, 1, 2, 3),
      ...mirrored(9, 5, 1, 2, 3),
      ...mirrored(3, 7, 2, 1, 3),
      ...mirrored(5, 8, 2, 1, 3),
      ...mirrored(3, 22, 2, 1, 2),
      ...mirrored(5, 21, 2, 1, 2),
      ...mirrored(8, 27, 1, 2, 2),
      ...mirrored(9, 25, 1, 2, 2),
      { shape: heart(16, 15.8, 9.4), mat: 'rose', shade: 'dome', domeDepth: 4.5 },
    ],
    glints: [
      [10.5, 11.5],
      [10.5, 12.5],
      [11.5, 10.5],
    ],
  };
}

export const SERVICE_ICON_SPECS = Object.freeze({ 'heal-all': healAll() });

/** Pure: { id: data URI } for every service icon. Same specs, same bytes. */
export function buildServiceIcons() {
  return Object.fromEntries(
    Object.entries(SERVICE_ICON_SPECS).map(([id, spec]) => {
      const { rgba, size } = renderIcon(spec, SERVICE_ICON_SIZE, MATERIALS);
      const png = encodeIndexed(rgba, size, size);
      return [id, `data:image/png;base64,${png.toString('base64')}`];
    }),
  );
}
