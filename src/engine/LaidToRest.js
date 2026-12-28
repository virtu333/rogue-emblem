// LaidToRest.js — allies an event laid to rest (docs/specs/event-nodes.md §5 `layToRest`).
//
// A unit laid to rest at the Echo leaves `run.fallenUnits` for good, so no church, ruins or
// colosseum can offer to revive it. The record stays on `run.laidToRest` (the whole
// serialized unit, saved with the run) because the run still remembers them: their names
// stay taken, a fallen lord is still a lord the run has met (never offered again as a
// recruit or third lord), and the run record lists them among the fallen. Every reader
// that asks "who has this run lost?" calls everFallenUnits instead of reading fallenUnits.
//
// Pure: no Phaser, no randomness.

/** Units still awaiting revival plus units laid to rest. */
export function everFallenUnits(run) {
  return [
    ...(Array.isArray(run?.fallenUnits) ? run.fallenUnits : []),
    ...(Array.isArray(run?.laidToRest) ? run.laidToRest : []),
  ];
}

/**
 * The gear the convoy has no room for if this fallen ally is laid to rest now: it goes with
 * them for good. In the order RunManager._transferFallenUnitItems hands it over.
 */
export function gearLostWith(run, unit) {
  if (!unit) return [];
  const inventory = unit.inventory || [];
  const held = unit.weapon;
  const loose =
    held && !inventory.some((item) => item === held || (held.uid && item?.uid === held.uid));
  return run.convoyOverflow([...(loose ? [held] : []), ...inventory, ...(unit.consumables || [])]);
}
