// Every sprite's pose rig in one table (src/art/spriteRig/rigs.json): one record per source
// drawing, and which drawing each sprite key was cut from.
import { traceId } from './pipeline.mjs';
import { rigOf } from './rig.mjs';
import { DENSITY } from './place.mjs';
import { bakeEntries, poseFor, ROSTER } from '../roster.mjs';
import { CAST_MARKS, LOOSE_ROWS, WEAPON_MARKS } from '../weapon-marks.mjs';

/** The rig of one source drawing. */
export async function rigRecord(source, pose = null) {
  const { sprite } = await traceId(source);
  const loose = LOOSE_ROWS[source];
  return {
    source,
    ...rigOf(sprite, {
      pose: pose || poseFor(source),
      hint: ROSTER.sources[source]?.weaponAt || null,
      mark: WEAPON_MARKS[source] ?? null,
      cast: CAST_MARKS[source] ?? null,
    }),
    ...(loose ? { loose } : {}),
  };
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
