// critSheets — the poses of the class and lord critical hits, in each fighter's own colours.
//
// A body's sheet (assets/sprites/crits/) holds a colour number for every pixel; the colours
// behind them come with the sprite (art/critMoves/casts.json). While a battle runs, each
// fighter on the map that has such a crit gets its sheet loaded and coloured a strip at a
// time from the idle ticker. A crit that comes first has its sheet made while the cut-in
// shows (hurryCrit), or, with no cut-in, at once. Everything is dropped when the battle's scene
// stops, and a sheet that cannot be had (or drawn) makes the crit the ordinary one.
//
// Ready sheets take 0.3 to 3.7 MB each, so the ticker stops at MAX_BYTES: first what every unit
// holds, then what an ally carries. One made for a blow pushes out those used longest ago.
//
// A fighter without such a crit for the weapon it holds plays the one everybody has with that
// weapon (critMoves/shared.js). Its sheet is cut here from its own map sprite, a pose at a time,
// with the weapon it really uses in its hand.
import { TRACED_PREFIX } from './battlefieldArtFlags.js';
import { canThrow, openRigOf, rigOf } from './unitPoses.js';

const ROWS = 32; // coloured at a time
const BUDGET_MS = 3; // and for how long, each time the idle ticker comes round
const HURRY_MS = 6; // the same, each frame of a cut-in
const FRAME_MS = 16;
const MAX_BYTES = 12 * 1024 * 1024; // what the ready sheets may take together

let crits = null; // art/critMoves/index.js, loaded with the first battle
let loading = null;
/** Sprite key, or sprite key and arm for a shared crit -> { canvas, ready, work } | null (none). */
const sheets = new Map();
const CELL = 128; // the size a map sprite must have for its poses to be cut here

/** Load the moves (once). */
function loadCrits() {
  loading ||= import('../art/critMoves/index.js').then(
    (module) => (crits = module),
    () => {
      loading = null; // offline mid-session: the next battle tries again
    },
  );
  return loading;
}

/** A shared crit's sheet as casts.json would have it: the poses in a row, each in its cell. */
const sharedBody = (names, rig) => ({
  by: crits.sharedSize(rig),
  cell: [CELL, CELL],
  across: names.length,
  count: names.length,
  frames: names,
  feet: [CELL / 2, CELL / 2 + 24],
  home: ['follow', 'rest'],
});

const now = () => globalThis.performance?.now?.() ?? 0;

const spriteKey = (graphic) => {
  const key = graphic?.texture?.key;
  return key?.startsWith?.(TRACED_PREFIX) ? key.slice(TRACED_PREFIX.length) : null;
};

const sheetUrl = (name) => `${import.meta.env.BASE_URL}assets/sprites/crits/${name}.webp`;

async function begin(key, cast) {
  const entry = { canvas: null, ready: false, loading: true };
  sheets.set(key, entry);
  const image = new Image();
  try {
    image.src = sheetUrl(cast.name);
    await image.decode();
    if (sheets.get(key) !== entry) return; // the battle ended meanwhile
    const canvas = makeCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) entry.work = { colours: cast.colours, image, canvas, ctx, row: 0 };
  } catch {
    if (sheets.get(key) === entry) sheets.set(key, null);
  }
  entry.loading = false;
}

/** Colour the next strip of a sheet. */
function strip(entry) {
  const { colours, image, canvas, ctx, row } = entry.work;
  const rows = Math.min(ROWS, canvas.height - row);
  ctx.drawImage(image, 0, row, canvas.width, rows, 0, row, canvas.width, rows);
  const pixels = ctx.getImageData(0, row, canvas.width, rows);
  crits.colourSheet(pixels.data, colours);
  ctx.putImageData(pixels, 0, row);
  entry.work.row += rows;
  if (entry.work.row < canvas.height) return;
  entry.canvas = canvas;
  entry.ready = true;
  entry.work = null;
}

const sharedKey = (key, arm) => `${key}|${arm ?? 'own'}`;

/** Cut a shared crit's poses from a sprite, yielding after each. */
function* cutPoses(entry, graphic, arm) {
  const held = crits.heldBy(arm);
  const sprite = openRigOf(graphic, held);
  if (!sprite || sprite.size !== CELL) return;
  const kind = held?.kind ?? sprite.rig.pose;
  const names = crits.sharedPoses(kind);
  const canvas = makeCanvas(CELL * names.length, CELL);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  yield;
  // the blow again, by the same body with nothing in its hand
  const empty = openRigOf(graphic, { kind });
  const draw = (name) => {
    if (name === 'rest') return sprite.rest();
    if (name === 'duck') return sprite.pose('body', name).img;
    if (name === 'open') return empty.pose('side', 'hit').img;
    const [step, set = 'side'] = name.split('-').reverse(); // 'hit', 'up-hit'
    return sprite.pose(set, step).img;
  };
  for (const [i, name] of names.entries()) {
    const img = draw(name);
    const pixels = ctx.createImageData(CELL, CELL);
    new Uint32Array(pixels.data.buffer).set(img.px);
    ctx.putImageData(pixels, i * CELL, 0);
    yield;
  }
  entry.canvas = canvas;
  entry.body = sharedBody(names, sprite.rig);
  entry.ready = true;
}

/**
 * What a blow needs: { name (of its sheet), crit, start() }, or null for an ordinary crit.
 * @param {object} blow { weaponType, familyId, distance, steep } (critMoves' critFor)
 */
function needed(graphic, blow) {
  const key = spriteKey(graphic);
  if (!key) return null;
  const own = crits.critFor(key, blow);
  if (own?.move.still) return { name: null, crit: own }; // nothing to cut
  if (own) return { name: key, crit: own, start: () => begin(key, crits.castOf(key)) };
  const crit = crits.sharedFor(rigOf(graphic), blow);
  if (!crit) return null;
  return { name: sharedKey(key, crit.arm), crit, start: () => cut(key, graphic, crit.arm) };
}

/** The sheets these weapons of a fighter's may need: [{ name, start() }]. */
function wanted({ graphic }, weapons) {
  const out = new Map();
  for (const { type, range } of weapons) {
    const blows = canThrow(range) ? [{ distance: 1 }, { distance: 2 }] : [{ distance: 1 }];
    if (type === 'Bow') blows.push({ distance: 2, steep: 'up' });
    for (const each of blows) {
      const need = needed(graphic, { weaponType: type, ...each });
      if (need?.name) out.set(need.name, need);
    }
  }
  return [...out.values()];
}

function cut(key, graphic, arm) {
  const entry = { canvas: null, ready: false, steps: null };
  entry.steps = cutPoses(entry, graphic, arm);
  sheets.set(sharedKey(key, arm), entry);
}

/** The next bit of a sheet's work: true while there is more. Never throws. */
function step(name, entry) {
  try {
    if (entry.work) strip(entry);
    else if (entry.steps?.next().done) entry.steps = null;
  } catch (err) {
    // no picture, no special crit: the ordinary one is always there
    console.warn('[critSheets] no poses:', err?.message || err);
    discard(entry);
    sheets.set(name, null);
    return false;
  }
  return Boolean(entry.work || entry.steps);
}

/** Work at a sheet for `ms`: true while there is more. */
function workAt(name, ms) {
  const entry = sheets.get(name);
  const since = now();
  let more = Boolean(entry?.work || entry?.steps);
  while (more) {
    more = step(name, entry);
    if (now() - since >= ms) break;
  }
  return more;
}

const pictures = (entry) => [entry?.canvas, entry?.work?.canvas].filter(Boolean);
const bytesOf = (entry) => pictures(entry).reduce((n, c) => n + c.width * c.height * 4, 0);
const bytes = () => [...sheets.values()].reduce((n, entry) => n + bytesOf(entry), 0);

function discard(entry) {
  for (const canvas of pictures(entry)) canvas.width = canvas.height = 0;
  if (entry) Object.assign(entry, { canvas: null, work: null, steps: null, ready: false });
}

/** Let go of the sheets used longest ago, but not of `keep`, until the rest fits. */
function makeRoom(keep) {
  let total = bytes();
  for (const [name, entry] of sheets) {
    if (total <= MAX_BYTES) return;
    if (name === keep || !entry?.ready) continue;
    total -= bytesOf(entry);
    discard(entry);
    sheets.delete(name);
  }
}

/** A little work towards the sheets of the units on the map (called from the idle ticker). */
export function warmCritSheets(units) {
  if (typeof document === 'undefined') return;
  if (!crits) return void loadCrits();
  const seen = units.filter((u) => u?.graphic?.visible !== false && spriteKey(u?.graphic));
  const full = bytes() >= MAX_BYTES;
  // The weapon in hand before the others; those only for an ally, whose player picks one just
  // before the blow.
  const held = (u) => [u.weapon].filter(Boolean);
  const carried = (u) => (u.faction === 'player' ? (u.inventory ?? []).filter(Boolean) : []);
  for (const weapons of [held, carried])
    for (const u of seen)
      for (const { name, start } of wanted(u, weapons(u))) {
        if (!sheets.has(name)) {
          if (full) continue;
          start();
          return;
        }
        const entry = sheets.get(name);
        if (!entry?.work && !entry?.steps) continue;
        workAt(name, BUDGET_MS);
        return;
      }
}

/** A crit is coming, its cut-in first: have its sheet ready when that is over. */
export function hurryCrit(unit, blow) {
  const need = crits && typeof document !== 'undefined' && needed(unit?.graphic, blow);
  if (!need?.name) return;
  if (!sheets.has(need.name)) need.start();
  const entry = sheets.get(need.name);
  const on = () => {
    if (!entry || sheets.get(need.name) !== entry) return;
    if (workAt(need.name, HURRY_MS) || entry.loading) setTimeout(on, FRAME_MS);
  };
  on();
}

/**
 * The crit this unit's sprite plays with this blow, or null. One whose sheet is not made yet is
 * null too, unless `finish`: then what is left of it is done now (all but a picture that is
 * still loading).
 */
export function readyCrit(unit, blow, { finish = false } = {}) {
  const need = crits && needed(unit?.graphic, blow);
  if (!need) return null;
  const { name, crit } = need;
  if (!name) return { ...crit, body: null, sheet: null, length: crits.lengthOf(crit.move) };
  if (finish && !sheets.get(name)?.ready && typeof document !== 'undefined') {
    if (!sheets.has(name)) need.start();
    workAt(name, Infinity);
  }
  const sheet = sheets.get(name);
  if (!sheet?.ready) return null;
  if (finish) {
    // the last one used is the last to go
    sheets.delete(name);
    sheets.set(name, sheet);
    makeRoom(name);
  }
  return { body: sheet.body, ...crit, sheet: sheet.canvas, length: crits.lengthOf(crit.move) };
}

/** A CritStage for a ready crit. */
export const stageOf = (crit, place) => new crits.CritStage({ ...crit, ...place, makeCanvas });

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Free every sheet (the battle's scene is stopping). */
export function releaseCritSheets() {
  for (const entry of sheets.values()) discard(entry);
  sheets.clear();
}
