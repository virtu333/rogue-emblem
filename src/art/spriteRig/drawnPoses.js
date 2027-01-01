// drawnPoses — attack poses drawn for one body, in place of those cut from its rest pose (pure).
//
// `drawnPoses.json` is written by tools/art/video-poses/build.mjs: each pose a trimmed picture
// as rows of signs, one a pixel, and for each sprite that shares the body the colour behind
// every sign, so an outfit in other colours costs a palette. A sprite without an entry, or a
// set it lacks (a strike up or down), keeps the rig's poses.
import { packRgba } from './rigPixels.js';
import { arcSmear } from './smear.js';

/** The widest turn a streak is drawn for: past a half turn it would go round the other way. */
const MAX_SWEEP = 2.95;

const unhex = (h) => packRgba(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
const angleOf = ({ grip, tip }) => Math.atan2(tip[1] - grip[1], tip[0] - grip[0]);

/** A sprite's drawn poses out of the table (drawnPoses.json), or null. */
export function drawnSprite(table, key) {
  const entry = Object.hasOwn(table.sprites, key) ? table.sprites[key] : null;
  if (!entry) return null;
  const { sets } = table.bodies[entry.body];
  const colour = new Map(entry.colours.map((hex, i) => [table.signs[i], unhex(hex)]));

  /** The pose a name stands for (a second blow may be drawn as the first). */
  const realName = (set, name) => sets[set].again[name] ?? name;
  const mark = (p) => ({
    grip: p.grip,
    tip: p.tip,
    angle: angleOf(p),
    reach: Math.hypot(p.tip[0] - p.grip[0], p.tip[1] - p.grip[1]),
  });

  return {
    has: (set) => Object.hasOwn(sets, set),
    names: (set) => [...Object.keys(sets[set].poses), ...Object.keys(sets[set].again)],
    realName,
    /** { img, x, y, weapon }: a trimmed picture and where its corner lies in the cell. */
    pose(set, name) {
      const p = sets[set].poses[realName(set, name)];
      if (!p) return null;
      const w = p.rows[0].length;
      const img = { w, h: p.rows.length, px: new Uint32Array(w * p.rows.length) };
      p.rows.forEach((row, y) => {
        for (let x = 0; x < w; x++) img.px[y * w + x] = colour.get(row[x]) ?? 0;
      });
      return { img, x: p.x, y: p.y, weapon: mark(p) };
    },
    /** The blade's streak into a pose, over the head and down in front; null without one. */
    smear(set, name, size) {
      const start = sets[set].smears[realName(set, name)];
      if (!start) return null;
      const from = mark(sets[set].poses[start]);
      const to = mark(sets[set].poses[realName(set, name)]);
      const turn = (to.angle - from.angle + 4 * Math.PI) % (2 * Math.PI);
      from.angle = to.angle - Math.min(turn, MAX_SWEEP);
      return arcSmear(size, from, to, 'arc', table.density / 1.5);
    },
  };
}
