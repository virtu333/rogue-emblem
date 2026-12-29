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

const poly = (pts) => ({ kind: 'poly', pts });
const rect = (x, y, w, h) => ({ kind: 'rect', x, y, w, h });
const ellipse = (cx, cy, rx, ry) => ({ kind: 'ellipse', cx, cy, rx, ry });

/** A four-pointed glint of light rising off the water, `r` from its middle to a point. */
function mote(x, y, r) {
  const n = r * 0.28;
  const pts = [
    [x, y - r],
    [x + n, y - n],
    [x + r, y],
    [x + n, y + n],
    [x, y + r],
    [x - n, y + n],
    [x - r, y],
    [x - n, y - n],
  ];
  return { shape: poly(pts), mat: 'leaf', level: 4, emissive: true, casts: false };
}

// The font stands in a dark socket, so its stone catches more light than an item's would.
const STONE_LIGHT = [0.22, 0.62];

/** Heal all: the church's font, its blessed water alight and rising. */
function healAll() {
  return {
    parts: [
      // foot, stem and bowl
      { shape: rect(9, 26.5, 14, 2.6), mat: 'stone', shade: 'bevel', thresholds: STONE_LIGHT },
      {
        shape: poly([
          [13, 20],
          [19, 20],
          [20, 26.5],
          [12, 26.5],
        ]),
        mat: 'stone',
        shade: 'cyl',
        axis: [0, 1],
        thresholds: STONE_LIGHT,
      },
      {
        shape: poly([
          [4.5, 14.5],
          [27.5, 14.5],
          [25, 19],
          [20, 22],
          [12, 22],
          [7, 19],
        ]),
        mat: 'stone',
        shade: 'dome',
        thresholds: STONE_LIGHT,
      },
      // the pale rim, the water in it and the light lying on the water
      { shape: ellipse(16, 14.5, 11.8, 3.6), mat: 'stone', level: 4, sep: true },
      { shape: ellipse(16, 14.6, 9.8, 2.4), mat: 'leaf', level: 3, emissive: true },
      { shape: { kind: 'capsule', a: [11, 14], b: [17, 14], r: 0.5 }, mat: 'leaf', level: 4 },
      mote(16, 6, 4.6),
      mote(9, 9, 2.2),
      mote(23, 8, 2.6),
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
