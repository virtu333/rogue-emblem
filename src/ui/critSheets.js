// critSheets — the poses of the class and lord critical hits, in each fighter's own colours.
//
// A body's sheet (assets/sprites/crits/) holds a colour number for every pixel; the colours
// behind them come with the sprite (art/critMoves/casts.json). While a battle runs, each
// fighter on the map that has such a crit gets its sheet loaded and coloured a strip at a
// time from the idle ticker, so a crit never waits: one whose sheet is not ready yet is the
// ordinary one. Everything is dropped when the battle's scene stops.
//
// A fighter without such a crit for the weapon it holds plays the one everybody has with that
// weapon (critMoves/shared.js). Its sheet is cut here from its own map sprite, a pose at a time,
// with the weapon it really uses in its hand.
import { parseRange } from '../engine/Combat.js';
import { TRACED_PREFIX } from './battlefieldArtFlags.js';
import { openRigOf, rigOf } from './unitPoses.js';

const ROWS = 32; // coloured at a time
const BUDGET_MS = 3; // and for how long, each time the idle ticker comes round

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
const SHARED_BODY = {
  cell: [CELL, CELL],
  get across() {
    return crits.SHARED_POSES.length;
  },
  get count() {
    return crits.SHARED_POSES.length;
  },
  get frames() {
    return crits.SHARED_POSES;
  },
  feet: [CELL / 2, CELL / 2 + 24],
  home: ['follow', 'rest'],
};

const now = () => globalThis.performance?.now?.() ?? 0;

const spriteKey = (graphic) => {
  const key = graphic?.texture?.key;
  return key?.startsWith?.(TRACED_PREFIX) ? key.slice(TRACED_PREFIX.length) : null;
};

const sheetUrl = (name) => `${import.meta.env.BASE_URL}assets/sprites/crits/${name}.webp`;

async function begin(key, cast) {
  const entry = { canvas: null, ready: false };
  sheets.set(key, entry);
  const image = new Image();
  image.src = sheetUrl(cast.name);
  try {
    await image.decode();
  } catch {
    if (sheets.get(key) === entry) sheets.set(key, null);
    return;
  }
  if (sheets.get(key) !== entry) return; // the battle ended meanwhile
  const canvas = makeCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) entry.work = { colours: cast.colours, image, canvas, ctx, row: 0 };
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
const canThrow = (range) => Boolean(range) && parseRange(String(range)).max > 1;

/** Cut a shared crit's poses from a sprite, yielding after each. */
function* cutPoses(entry, graphic, arm) {
  const held = crits.heldBy(arm);
  const sprite = openRigOf(graphic, held);
  if (!sprite || sprite.size !== CELL) return;
  const names = crits.SHARED_POSES;
  const canvas = makeCanvas(CELL * names.length, CELL);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  yield;
  // the blow again, by the same body with nothing in its hand
  const kind = held?.kind ?? sprite.rig.pose;
  const empty = openRigOf(graphic, { kind });
  for (const [i, name] of names.entries()) {
    const img =
      name === 'rest'
        ? sprite.rest()
        : name === 'duck'
          ? sprite.pose('body', name).img
          : (name === 'open' ? empty.pose('side', 'hit') : sprite.pose('side', name)).img;
    const pixels = ctx.createImageData(CELL, CELL);
    new Uint32Array(pixels.data.buffer).set(img.px);
    ctx.putImageData(pixels, i * CELL, 0);
    yield;
  }
  entry.canvas = canvas;
  entry.ready = true;
}

/**
 * The sheets this fighter may need: [[name, begin()]]. The player picks the weapon just before
 * the blow, so an ally's are made for all it carries.
 */
function wanted(unit, key) {
  const { graphic, weapon, faction, inventory } = unit;
  const out = new Map();
  const own = crits.castOf(key);
  if (own) out.set(key, () => begin(key, own));
  const rig = rigOf(graphic);
  const carried = faction === 'player' ? (inventory ?? []) : [];
  for (const { type, range } of [weapon, ...carried].filter(Boolean)) {
    for (const distance of canThrow(range) ? [1, 2] : [1]) {
      const blow = { weaponType: type, distance };
      const shared = !crits.critFor(key, blow) && crits.sharedFor(rig, blow);
      if (shared) out.set(sharedKey(key, shared.arm), () => cut(key, graphic, shared.arm));
    }
  }
  return out;
}

function cut(key, graphic, arm) {
  const entry = { canvas: null, ready: false, steps: null };
  entry.steps = cutPoses(entry, graphic, arm);
  sheets.set(sharedKey(key, arm), entry);
}

/** The next bit of a sheet's work: true while there is more. */
function step(entry) {
  if (entry.work) strip(entry);
  else if (entry.steps) {
    try {
      if (entry.steps.next().done) entry.steps = null;
    } catch (err) {
      console.warn('[critSheets] no poses:', err?.message || err);
      entry.steps = null;
    }
  }
  return Boolean(entry.work || entry.steps);
}

/** A little work towards the sheets of the units on the map (called from the idle ticker). */
export function warmCritSheets(units) {
  if (typeof document === 'undefined') return;
  if (!crits) return void loadCrits();
  for (const u of units) {
    const key = u?.graphic?.visible === false ? null : spriteKey(u?.graphic);
    if (!key) continue;
    for (const [name, start] of wanted(u, key)) {
      if (!sheets.has(name)) {
        start();
        return;
      }
      const entry = sheets.get(name);
      if (!entry?.work && !entry?.steps) continue;
      const since = now();
      while (step(entry) && now() - since < BUDGET_MS);
      return;
    }
  }
}

/**
 * The crit this unit's sprite plays with this blow, its sheet ready, or null.
 * @param {object} blow { weaponType, familyId, distance }
 */
export function readyCrit(unit, blow) {
  const key = crits && spriteKey(unit?.graphic);
  if (!key) return null;
  const own = crits.critFor(key, blow);
  const crit = own ?? crits.sharedFor(rigOf(unit.graphic), blow);
  const sheet = crit && sheets.get(own ? key : sharedKey(key, crit.arm));
  if (!sheet?.ready) return null;
  return { body: SHARED_BODY, ...crit, sheet: sheet.canvas, length: crits.lengthOf(crit.move) };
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
  for (const sheet of sheets.values())
    for (const canvas of [sheet?.canvas, sheet?.work?.canvas])
      if (canvas) canvas.width = canvas.height = 0;
  sheets.clear();
}
