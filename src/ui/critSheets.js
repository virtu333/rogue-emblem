// critSheets — the poses of the class and lord critical hits, in each fighter's own colours.
//
// A body's sheet (assets/sprites/crits/) holds a colour number for every pixel; the colours
// behind them come with the sprite (art/critMoves/casts.json). While a battle runs, each
// fighter on the map that has such a crit gets its sheet loaded and coloured a strip at a
// time from the idle ticker, so a crit never waits: one whose sheet is not ready yet is the
// ordinary one. Everything is dropped when the battle's scene stops.
import { TRACED_PREFIX } from './battlefieldArtFlags.js';

const ROWS = 32; // coloured at a time
const BUDGET_MS = 3; // and for how long, each time the idle ticker comes round

let crits = null; // art/critMoves/index.js, loaded with the first battle
let loading = null;
const sheets = new Map(); // sprite key -> { canvas, ready, work } | null (none to be had)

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

/** A little work towards the sheets of the units on the map (called from the idle ticker). */
export function warmCritSheets(units) {
  if (typeof document === 'undefined') return;
  if (!crits) return void loadCrits();
  for (const u of units) {
    const key = u?.graphic?.visible === false ? null : spriteKey(u?.graphic);
    if (!key) continue;
    if (!sheets.has(key)) {
      const cast = crits.castOf(key);
      if (!cast) sheets.set(key, null);
      else {
        begin(key, cast);
        return;
      }
    } else if (sheets.get(key)?.work) {
      const entry = sheets.get(key);
      const start = now();
      do strip(entry);
      while (entry.work && now() - start < BUDGET_MS);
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
  const sheet = key && sheets.get(key);
  if (!sheet?.ready) return null;
  const crit = crits.critFor(key, blow);
  return crit && { ...crit, sheet: sheet.canvas, length: crits.lengthOf(crit.move) };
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
