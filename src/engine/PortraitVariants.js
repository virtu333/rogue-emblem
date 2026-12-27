// Portrait variety: which face a generic unit wears (pure, no Phaser).
//
// Each base class line (a base class and its promotions) has several people
// ("identities", src/data/portraitVariants.json, built by
// tools/art/portrait-variants). A unit stores its person in
// `unit.portraitVariant` once, when it is created, recruited, hired or
// offered as a boss recruit, so the face is stable for the unit's lifetime:
// promotion only changes which drawing of that person is shown (the same
// Fighter becomes the same Warrior). Enemies store one of their class's enemy
// faces, keyed by their spawn identity.
//
// Choices are stable hashes of (run seed, name, class) - never Math.random,
// which is the battle RNG during battles - and prefer a person no one else in
// the roster (or the recently fallen) already wears. A name that reads as a
// man or a woman (data/recruits.json name pools) gets a matching face.
// Lords and bosses keep their own portraits and never get a variant.
//
// Female-only classes (table.femaleOnlyClasses: the base Pegasus Knight; its
// Falcon Knight and Wyvern Lord promotions have men too) always show a woman, for
// recruits, hires and enemies: the name's gender, a stored person or an enemy
// face of the other gender never overrides it. A stored person is never rewritten
// (it comes back if the unit leaves the class); displayedPerson does the mapping.
import table from '../data/portraitVariants.json' with { type: 'json' };
import classList from '../../data/classes.json' with { type: 'json' };

export const PORTRAIT_VARIANTS = table;

/** FNV-1a with a murmur3 finalizer: stable, well-mixed 32-bit hash. */
export function stableHash(text) {
  let h = 2166136261 >>> 0;
  const s = String(text ?? '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

const seedOf = (seed) => (Number.isFinite(Number(seed)) ? Number(seed) >>> 0 : 0);

/** Lords and bosses keep their own portraits. */
export function wearsOwnPortrait(unit) {
  return Boolean(unit?.isLord || unit?.isBoss || unit?.specialCharId);
}

/** True for a class only women fill (Pegasus Knight, Falcon Knight). */
export function isFemaleOnlyClass(className) {
  return (table.femaleOnlyClasses || []).includes(className);
}

/** 'm' | 'f' | null: the unit's stored person's gender, else its name's. */
export function unitGender(unit) {
  const person = unit?.portraitVariant;
  if (isPortraitPerson(person)) return table.identities[person].gender || null;
  return nameGender(unit?.name);
}

/** Whether this person may wear this class (female-only classes take women only). */
function personFitsClass(person, className) {
  return !isFemaleOnlyClass(className) || table.identities[person]?.gender === 'f';
}

/** 'm' | 'f' | null for a recruit name ("Bram 2" reads as "Bram"). */
export function nameGender(name) {
  const base = String(name || '')
    .replace(/\s+\d+$/, '')
    .trim();
  return table.names[base] || null;
}

/** People who have a drawing in this class. */
export function portraitPeopleForClass(className) {
  return table.classes[className] || [];
}

export function isPortraitPerson(person) {
  return typeof person === 'string' && Boolean(table.identities[person]);
}

function orderPeople(pool, key) {
  return [...pool].sort(
    (a, b) => stableHash(`${key}|${a}`) - stableHash(`${key}|${b}`) || (a < b ? -1 : 1),
  );
}

/**
 * The person for a new unit: hash order over the class's people (gender
 * matched to the name when known), skipping people in `taken`, then in
 * `avoid` (a softer preference), before allowing a repeat.
 * @param {{name?:string, className:string, seed?:number, taken?:Iterable<string>, avoid?:Iterable<string>}} o
 * @returns {string|null}
 */
export function choosePortraitPerson({ name, className, seed, taken = [], avoid = [] }) {
  let pool = portraitPeopleForClass(className);
  if (!pool.length) return null;
  const gender = isFemaleOnlyClass(className) ? 'f' : nameGender(name);
  if (gender) {
    const matching = pool.filter((p) => table.identities[p].gender === gender);
    if (matching.length) pool = matching;
  }
  const ordered = orderPeople(pool, `${seedOf(seed)}|${name || ''}|${className}`);
  const hard = new Set(taken);
  const soft = new Set(avoid);
  return (
    ordered.find((p) => !hard.has(p) && !soft.has(p)) ||
    ordered.find((p) => !hard.has(p)) ||
    ordered[0]
  );
}

/** Enemy face id for a class from a stable spawn key (null when the class has one face). */
export function chooseEnemyFace(className, key) {
  const pool = enemyFacesFor(className);
  if (pool.length < 2) return pool[0] || null;
  return pool[stableHash(`enemy|${key}|${className}`) % pool.length];
}

/** An enemy class's faces; the female-only classes keep only the women's. */
function enemyFacesFor(className) {
  const faces = table.enemy[className] || [];
  if (!isFemaleOnlyClass(className)) return faces;
  const women = faces.filter((id) => table.enemyGender?.[id] === 'f');
  return women.length ? women : faces;
}

/**
 * The Lieutenant's hooded soldiers (docs/specs/hooded-soldiers.md): the classes drawn with
 * a hood and red eyes. A look only. Which unit wears it is art/hoodedSoldiers.js's choice;
 * it is stored as the unit's face and its map sprite follows (TracedSprites.tracedKeyFor).
 */
export const HOODED_CLASSES = Object.freeze([
  'Soldier',
  'Swordmaster',
  'Hero',
  'General',
  'Paladin',
  'Warrior',
  'Sniper',
  'Sage',
]);

/** A class's hooded face id (its map sprite's key too), or null when it has none. */
export function hoodedFaceFor(className) {
  return HOODED_CLASSES.includes(className) ? `enemy_${className.toLowerCase()}__hood` : null;
}

/** Whether an enemy wears its class's hooded face (never a boss or a named captain). */
export function wearsHood(unit) {
  if (unit?.faction !== 'enemy' || wearsOwnPortrait(unit)) return false;
  const face = hoodedFaceFor(unit.className);
  return Boolean(face) && unit.portraitVariant === face;
}

function isEnemyFace(unit, value) {
  if (typeof value !== 'string') return false;
  // a hooded face is worn when given and never drawn from the class's own pool
  return enemyFacesFor(unit?.className).includes(value) || value === hoodedFaceFor(unit?.className);
}

const peopleOf = (units, except) =>
  (units || [])
    .filter((u) => u && u !== except && !wearsOwnPortrait(u) && u.faction !== 'enemy')
    .map((u) => u.portraitVariant)
    .filter(isPortraitPerson);

/**
 * Give a unit its face once (idempotent: an existing valid choice is kept).
 * Player-side units get a person; enemies get an enemy face from `spawnKey`.
 * @param {object} unit
 * @param {{roster?:object[], fallen?:object[], others?:object[], seed?:number, spawnKey?:string, hooded?:boolean}} context
 *   roster/others: units whose people are taken; fallen: people to avoid if possible;
 *   hooded: an enemy of a hooded class wears that face
 * @returns {string|null} the stored value
 */
export function assignPortraitVariant(unit, context = {}) {
  if (!unit || wearsOwnPortrait(unit)) return null;
  const { roster = [], fallen = [], others = [], seed, spawnKey, hooded = false } = context;
  if (unit.faction === 'enemy') {
    if (isEnemyFace(unit, unit.portraitVariant)) return unit.portraitVariant;
    const key = spawnKey ?? `${unit.name}|${unit.level ?? ''}`;
    const face = (hooded && hoodedFaceFor(unit.className)) || chooseEnemyFace(unit.className, key);
    if (face) unit.portraitVariant = face;
    return face;
  }
  if (isPortraitPerson(unit.portraitVariant)) return unit.portraitVariant;
  const person = choosePortraitPerson({
    name: unit.name,
    className: unit.className,
    seed,
    taken: [...peopleOf(roster, unit), ...peopleOf(others, unit)],
    avoid: peopleOf(fallen, unit),
  });
  if (person) unit.portraitVariant = person;
  return person;
}

/**
 * Assign faces to several units in order, each one seeing the choices made
 * before it (candidates offered together never share a face).
 */
export function assignPortraitVariants(units, context = {}) {
  const assigned = [];
  for (const unit of units || []) {
    assignPortraitVariant(unit, { ...context, others: [...(context.others || []), ...assigned] });
    assigned.push(unit);
  }
  return units;
}

/**
 * Legacy saves: units from before portrait variety get a stable,
 * de-duplicated person on load. Roster order decides ties, so loading the
 * same save twice gives the same faces; units that have one keep it, even a
 * man now in a female-only class: the stored person is never rewritten (it comes
 * back if he leaves the line), displayedPerson maps it to a woman.
 */
export function backfillPortraitVariants(roster = [], { fallen = [], seed } = {}) {
  const all = [...(roster || []), ...(fallen || [])];
  const missing = all.filter(
    (u) =>
      u && !wearsOwnPortrait(u) && u.faction !== 'enemy' && !isPortraitPerson(u.portraitVariant),
  );
  for (const unit of missing)
    assignPortraitVariant(unit, { roster: all.filter((u) => u !== unit), seed });
  return missing.length;
}

/**
 * The person a player-side unit shows in its current class, or null (lords,
 * bosses, enemies, classes without people). This is the one resolver for
 * the map sprite (TracedSprites.tracedKeyFor) and, inside a person's own line,
 * for the portrait too (variantPortraitId, through facePerson). Units without a stored choice (previews, units that never
 * passed an assignment point) get a stable hash-based person that is not
 * persisted. A unit reclassed out of its line gets a stable counterpart of the
 * same gender here, for the map sprite (sprites exist only inside a person's own
 * line); its portrait keeps its own face (facePerson), so after a cross-line reclass
 * the portrait and the sprite are two people of the same gender.
 */
export function displayedPerson(unit) {
  if (!unit || wearsOwnPortrait(unit) || unit.faction === 'enemy') return null;
  const person = isPortraitPerson(unit.portraitVariant)
    ? unit.portraitVariant
    : choosePortraitPerson({ name: unit.name, className: unit.className, seed: 0 });
  if (!person) return null;
  if (table.identities[person].renders[unit.className] && personFitsClass(person, unit.className))
    return person;
  // Reclassed into another line (or into a female-only class as a man): a stable
  // counterpart of the same gender, a woman where the class takes only women.
  const pool = portraitPeopleForClass(unit.className);
  if (!pool.length) return null;
  const gender = isFemaleOnlyClass(unit.className) ? 'f' : table.identities[person].gender;
  const same = pool.filter((p) => table.identities[p].gender === gender);
  const pick = (same.length ? same : pool)[stableHash(person) % (same.length || pool.length)];
  return table.identities[pick].renders[unit.className] ? pick : null;
}

const TIER_OF_CLASS = new Map(classList.map((c) => [c.name, c.tier || 'base']));

/**
 * The person whose FACE a player-side unit shows. A reclass into another line has
 * no drawing of the same person in the new class, and a different man would read
 * as a different unit, so the unit keeps its own face (the drawing in its own
 * line). Only a female-only class a man cannot wear (displayedPerson's rule) and
 * a class without people (null: the class's own portrait) change that.
 */
export function facePerson(unit) {
  if (!unit || wearsOwnPortrait(unit) || unit.faction === 'enemy') return null;
  if (!portraitPeopleForClass(unit.className).length) return null;
  const person = isPortraitPerson(unit.portraitVariant)
    ? unit.portraitVariant
    : choosePortraitPerson({ name: unit.name, className: unit.className, seed: 0 });
  if (!person) return null;
  return personFitsClass(person, unit.className) ? person : displayedPerson(unit);
}

/**
 * Remember the class whose drawing a unit's face is shown in when a reclass takes
 * it out of its person's line (`unit.portraitFaceClass`, saved; absent otherwise):
 * a Berserker sealed into a Swordmaster keeps the Berserker drawing, not the line's
 * first promoted one. A seal back into a drawn class clears it; a second seal out
 * keeps the first (the class that was last drawn).
 */
export function noteReclassFace(unit, fromClass, toClass) {
  const person = unit?.portraitVariant;
  if (!isPortraitPerson(person) || wearsOwnPortrait(unit)) return;
  const renders = table.identities[person].renders;
  if (renders[toClass]) delete unit.portraitFaceClass;
  else if (!unit.portraitFaceClass && renders[fromClass]) unit.portraitFaceClass = fromClass;
}

/**
 * A person's drawing outside the class they stand in: the class the face was last
 * drawn in (noteReclassFace) while the unit is still at that tier, else their own
 * line's drawing at the unit's tier (old saves, previews).
 */
function keptDrawing(person, unit) {
  const renders = table.identities[person].renders;
  const tier = unit.tier || TIER_OF_CLASS.get(unit.className) || 'base';
  const held = unit.portraitFaceClass;
  if (renders[held] && TIER_OF_CLASS.get(held) === tier) return renders[held];
  const classes = Object.keys(renders);
  const same = classes.find((c) => TIER_OF_CLASS.get(c) === tier);
  return renders[same || classes[0]];
}

/**
 * The portrait id a unit shows through its variant, or null (lords, bosses,
 * classes without variants). Player-side units show facePerson's drawing in
 * their class, or in their own line after a reclass across lines; enemies one
 * of their class's enemy faces. (The map sprite still uses displayedPerson:
 * sprites exist only inside a person's own line.)
 */
export function variantPortraitId(unit) {
  if (!unit || wearsOwnPortrait(unit)) return null;
  if (unit.faction === 'enemy') {
    if (isEnemyFace(unit, unit.portraitVariant)) return unit.portraitVariant;
    return chooseEnemyFace(
      unit.className,
      `${unit.battleEntityId || unit.name}|${unit.level ?? ''}`,
    );
  }
  const person = facePerson(unit);
  if (!person) return null;
  return table.identities[person].renders[unit.className] || keptDrawing(person, unit);
}
