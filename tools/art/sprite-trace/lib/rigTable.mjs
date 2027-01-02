// Every sprite's pose rig in one table (src/art/spriteRig/rigs.json): one record per source
// drawing, and which drawing each sprite key was cut from.
import { traceId } from './pipeline.mjs';
import { rigOf } from './rig.mjs';
import { marksAt } from './figureSize.mjs';
import { DENSITY } from './place.mjs';
import { bakeEntries, poseFor, ROSTER } from '../roster.mjs';
import { HEADS_FROM } from '../head-fits.mjs';
import { CAST_MARKS, WEAPON_MARKS } from '../weapon-marks.mjs';

/** The rig of one source drawing; a recoloured one has the rig of the drawing it is made from. */
export async function rigRecord(source, pose = null) {
  const drawn = ROSTER.sources[source].recolourOf ?? source;
  const { sprite, point = (p) => p } = await traceId(drawn);
  const rig = rigOf(sprite, {
    pose: pose || poseFor(source),
    hint: ROSTER.sources[drawn].weaponAt || null,
    mark: marksAt(WEAPON_MARKS[drawn], point) ?? null,
    cast: CAST_MARKS[drawn] ? point(CAST_MARKS[drawn]) : null,
  });
  // a head from another drawing: its hair is not a loose hem
  const head = HEADS_FROM[source];
  if (head) {
    const chin = point([0, Math.max(...head.outline.map(([, y]) => y)) + head.by[1]])[1];
    rig.loose = rig.loose.filter(([y]) => y >= chin);
  }
  return { source, ...rig };
}

export async function rigTable() {
  const bodies = [];
  const index = new Map();
  const sprites = {};
  for (const { key, source, pose } of bakeEntries()) {
    if (!index.has(source)) {
      index.set(source, bodies.length);
      bodies.push(await rigRecord(source, pose));
    }
    sprites[key] = index.get(source);
  }
  return { version: 1, density: DENSITY, bodies, sprites };
}

/** The table as text, one body per line. */
export function rigTableText({ version, density, bodies, sprites }) {
  const rows = bodies.map((body) => JSON.stringify(body)).join(',\n');
  return `{"version":${version},"density":${density},"bodies":[\n${rows}\n],"sprites":${JSON.stringify(sprites)}}\n`;
}
