// PlaceValidation.js — checks data/places.json and the road lines that name its grounds
// (docs/specs/named-places.md). Run by `npm run validate:data`; pure.

/** The longest a place's line, or one lord's words there, may be. */
export const PLACE_LINE_MAX = 90;
/** The longest a place's name may be: one line of the card on a phone held upright. */
export const PLACE_NAME_MAX = 24;
/** Lines a kind of ground must have to say about a stop in an act, so a run rarely repeats one. */
export const ROAD_LINES_MIN = 5;

const PLACE_KEYS = new Set(['id', 'name', 'ground', 'province', 'number', 'lines', 'after']);
const TALK_KEYS = new Set(['needs', 'visit', 'say']);
/** The act the empire renumbered: every battle, shop and church in it has an entry. */
const RECORD_ACT = 'act2';

const isText = (value, max) =>
  typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= max;

/** Every road-line pool of an act: [where, lines]. */
function roadPools(dialogue) {
  const byAct = {
    'nodeFlavor.battle': dialogue?.nodeFlavor?.battle,
    'nodeFlavor.elite': dialogue?.nodeFlavor?.elite,
    'nodeFlavor.boss': dialogue?.nodeFlavor?.boss,
    'nodeFlavor.recruit': dialogue?.nodeFlavor?.recruit,
    'nodeFlavor.captive': dialogue?.nodeFlavor?.captive,
    eliteVictory: dialogue?.eliteVictory,
    shopFlavor: dialogue?.shopFlavor,
    'churchFlavor.revival': dialogue?.churchFlavor?.revival,
    'churchFlavor.promotion': dialogue?.churchFlavor?.promotion,
  };
  return Object.entries(byAct).flatMap(([where, pools]) =>
    Object.entries(pools || {}).map(([act, lines]) => ({ where, act, lines })),
  );
}

/** The kinds of ground a pool's stops can stand on. */
function groundsOfPool(where, grounds) {
  if (where === 'shopFlavor') return ['shop'];
  if (where.startsWith('churchFlavor')) return ['church'];
  return grounds.filter((ground) => ground !== 'shop' && ground !== 'church');
}

/**
 * @param {object} places data/places.json
 * @param {{ mapTemplates: object, lords: object[], dialogue: object }} deps
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validatePlacesConfig(places, { mapTemplates, lords, dialogue }) {
  const errors = [];
  // The kinds of ground there are: what a map template can be, and the two services.
  const grounds = [...new Set([...Object.values(places.templates).flat(), 'shop', 'church'])];
  const lordNames = new Set(lords.map((lord) => lord.name));

  const templates = Object.values(mapTemplates)
    .flat()
    .filter((template) => template?.id);
  const templateIds = new Set(templates.map((template) => template.id));
  /** The kinds of ground an act's stops can be. */
  const groundsOfAct = (act) =>
    new Set([
      'shop',
      'church',
      ...templates
        .filter((template) => !template.acts || template.acts.includes(act))
        .flatMap((template) => places.templates[template.id] || []),
    ]);
  // `[]` is an answer (the map keeps its own name); a template left out is a mistake.
  for (const id of templateIds)
    if (!Array.isArray(places.templates[id])) errors.push(`templates: ${id} is not listed`);
  for (const id of Object.keys(places.templates))
    if (!templateIds.has(id)) errors.push(`templates: ${id} is no map template`);

  const ids = new Set();
  const names = new Set();
  const records = new Set();
  const lines = new Set();
  const groundsByAct = {};
  for (const [act, list] of Object.entries(places.acts)) {
    groundsByAct[act] = new Set(list.map((place) => place.ground));
    const mapped = groundsOfAct(act);
    for (const place of list) {
      const at = `${act}.${place.id}`;
      for (const key of Object.keys(place))
        if (!PLACE_KEYS.has(key)) errors.push(`${at}: unknown key ${key}`);
      if (!/^[a-z0-9_]+$/.test(place.id || '')) errors.push(`${at}: bad id`);
      if (ids.has(place.id)) errors.push(`${at}: id used twice`);
      ids.add(place.id);
      if (!isText(place.name, PLACE_NAME_MAX))
        errors.push(`${at}: name missing or over ${PLACE_NAME_MAX} characters`);
      const name = String(place.name).toLowerCase();
      if (names.has(name)) errors.push(`${at}: name "${place.name}" used twice`);
      names.add(name);
      // A ground no map of the act has is a name no stop can take.
      if (!mapped.has(place.ground)) errors.push(`${at}: no map of ${act} is ${place.ground}`);
      if (act === RECORD_ACT) {
        const record = `${place.province}/${place.ground}/${place.number}`;
        if (!places.records[place.ground]) errors.push(`${at}: ${place.ground} has no record word`);
        if (!places.provinces[place.province - 1]) errors.push(`${at}: no such province`);
        if (!(Number.isInteger(place.number) && place.number > 0)) errors.push(`${at}: bad number`);
        if (records.has(record)) errors.push(`${at}: the entry ${record} is used twice`);
        records.add(record);
      } else if (place.province || place.number)
        errors.push(`${at}: only ${RECORD_ACT} is numbered`);
      if (!Array.isArray(place.lines) || !place.lines.length)
        errors.push(`${at}: has no line of its own`);
      for (const line of place.lines || []) {
        if (!isText(line, PLACE_LINE_MAX))
          errors.push(`${at}: a line is empty or over ${PLACE_LINE_MAX} characters`);
        if (lines.has(line)) errors.push(`${at}: another place says "${line}"`);
        lines.add(line);
      }
      for (const talk of place.after || []) {
        for (const key of Object.keys(talk))
          if (!TALK_KEYS.has(key)) errors.push(`${at}.after: unknown key ${key}`);
        if (!talk.needs?.length) errors.push(`${at}.after: names no lord it needs`);
        for (const lord of talk.needs || [])
          if (!lordNames.has(lord)) errors.push(`${at}.after: no lord is called ${lord}`);
        for (const { speaker, line } of talk.say || []) {
          if (speaker !== '@friend' && !talk.needs?.includes(speaker))
            errors.push(`${at}.after: ${speaker} speaks but is not needed`);
          if (!isText(line, PLACE_LINE_MAX))
            errors.push(`${at}.after: a line is empty or over ${PLACE_LINE_MAX} characters`);
        }
        if (!talk.say?.length) errors.push(`${at}.after: nobody speaks`);
      }
    }
  }

  const tags = new Set([...grounds, ...ids]);
  for (const { where, act, lines } of roadPools(dialogue)) {
    for (const entry of lines) {
      if (typeof entry === 'string') continue;
      const at = `dialogue ${where}.${act} "${String(entry?.line).slice(0, 30)}"`;
      if (typeof entry?.line !== 'string') errors.push(`${at}: no line`);
      if (!!entry?.at === !!entry?.not) errors.push(`${at}: needs one of at and not`);
      for (const tag of entry?.at || entry?.not || [])
        if (!tags.has(tag)) errors.push(`${at}: no ground or place is called ${tag}`);
    }
    // A ground with too few lines says the same thing at every stop.
    for (const ground of groundsOfPool(where, grounds)) {
      if (!groundsByAct[act]?.has(ground)) continue;
      const fit = lines.filter(
        (entry) =>
          typeof entry === 'string' ||
          (entry.at ? entry.at.includes(ground) : !entry.not?.includes(ground)),
      );
      if (fit.length < Math.min(ROAD_LINES_MIN, lines.length))
        errors.push(`dialogue ${where}.${act}: only ${fit.length} lines fit ${ground}`);
    }
  }
  return { valid: errors.length === 0, errors };
}
