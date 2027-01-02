// TakenNames.js — a unit whose name was taken in the last battle (engine/LastBattle.js), read by
// whatever must still know who it is. A leaf: no imports, so the serializer and the painters can
// both use it.
//
// `unit._taken`  { name, skill, skillAt, stats, whole? }: what the battle took and has to give back.
// `unit._look`   the fields a painter reads in place of the unit's own (a nameless lord keeps his
//                face; a copy on the enemy's side keeps the person's).

/** Who the unit is, whatever its card says now. */
export function trueNameOf(unit) {
  return unit?._taken?.name || unit?.name;
}

/** The unit as its painters see it. */
export function lookOf(unit) {
  return unit?._look ? { ...unit, ...unit._look } : unit;
}

/**
 * Put a taken name and skill back (mutates `unit`; a plain copy is fine). The stats are battle
 * deltas, and go back with every other one when the battle ends.
 */
export function giveNameBack(unit) {
  const taken = unit?._taken;
  if (!taken) return false;
  unit.name = taken.name;
  if (taken.skill != null && Array.isArray(unit.skills) && !unit.skills.includes(taken.skill)) {
    const skills = [...unit.skills];
    skills.splice(Math.min(skills.length, Math.max(0, taken.skillAt)), 0, taken.skill);
    unit.skills = skills;
  }
  delete unit._taken;
  delete unit._look;
  return true;
}
