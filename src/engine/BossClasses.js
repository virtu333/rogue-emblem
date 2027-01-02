// BossClasses — the two bosses with a class of their own (docs/specs/boss-classes.md): who
// holds it, and what each was before. A leaf: no imports, no draw.
//
// The class itself is data (classes.json), and who is seated as one is enemies.json. This
// module is for what data cannot say: a run locked before the class existed, and a save an
// older client must not open.

/** By boss name: the class he was fought as until January 2027, and his own. */
const OWN_CLASS = Object.freeze({
  'The Lieutenant': Object.freeze({ was: 'Hero', is: 'Glasswalker' }),
  'The Emperor': Object.freeze({ was: 'General', is: 'Autocrat' }),
});

const OWN_CLASS_NAMES = new Set(Object.values(OWN_CLASS).map((entry) => entry.is));

/** True for a class only one boss holds. */
export function isBossOwnClass(className) {
  return OWN_CLASS_NAMES.has(className);
}

/** The boss a class belongs to, by name, or null. A page about the class shows him. */
export function bossOfClass(className) {
  for (const [name, entry] of Object.entries(OWN_CLASS)) if (entry.is === className) return name;
  return null;
}

/**
 * Seats the two bosses as their own classes in battles a saved run has already drawn, in place.
 * A locked map keeps its spawns, so without this the Lieutenant of such a run would be a Hero
 * (with next to no Magic) holding a blade that now strikes with Magic. A battle already under
 * way keeps its units as they were saved, blade included.
 * @param {Record<string, { enemySpawns?: object[] }>|null} configs battleConfigsByNodeId
 * @returns {number} spawns changed
 */
export function reseatLockedBosses(configs) {
  let changed = 0;
  for (const config of Object.values(configs || {})) {
    for (const spawn of Array.isArray(config?.enemySpawns) ? config.enemySpawns : []) {
      const own = spawn?.isBoss === true ? OWN_CLASS[spawn.name] : null;
      if (!own || spawn.className !== own.was) continue;
      spawn.className = own.is;
      changed += 1;
    }
  }
  return changed;
}
