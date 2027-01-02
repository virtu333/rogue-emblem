// I/O-aware orchestration: roster id -> traced sprite (cached), bake entries -> frames.
import { readRaster } from './io.mjs';
import { splitFigures } from './figures.mjs';
import { recoverFigure, traceNative } from './trace.mjs';
import { estimateGridPitch } from './grid.mjs';
import { render } from './render.mjs';
import { paletteFor, unlightGrade, splitImage } from './treat.mjs';
import { idleFrames } from './motion.mjs';
import { finishHooded } from './hood.mjs';
import { hashString, addHeadband, makeBald } from './identity.mjs';
import { findPerson } from './person.mjs';
import { paint } from './paint.mjs';
import { DENSITY } from './place.mjs';
import { PERSON_MARKS } from '../person-marks.mjs';
import { wearHead, withHeadOf } from './headSize.mjs';
import { HEADS_FROM, HEAD_FITS } from '../head-fits.mjs';
import { recolour } from './recolour.mjs';
import { RECOLOURS } from '../recolours.mjs';
import { repaint } from './repaint.mjs';
import { figureAt, headLinesOf, marksAt } from './figureSize.mjs';
import { HEADS } from '../heads.mjs';
import { RIDERS, RIDERS_OWN, STANDS, STANDS_OWN } from '../size-fits.mjs';
import { REPAINTS } from '../repaints.mjs';
import { ROSTER, bakeEntries, peopleForClass } from '../roster.mjs';

const sheets = new Map();
const natives = new Map();
const traces = new Map();
const sheetPitch = new Map();

export async function loadNative(id) {
  if (natives.has(id)) return natives.get(id);
  const e = ROSTER.sources[id];
  if (!e) throw new Error(`Unknown roster id: ${id}`);
  let r = sheets.get(e.src);
  if (!r) {
    r = await readRaster(e.src);
    sheets.set(e.src, r);
  }
  const box = e.figure != null ? splitFigures(r, e.figures ?? 3)[e.figure] : r.alphaBounds(64);
  // optional: one grid per sheet (recipe `sheetGrid: true`) — every figure shares its pitch
  let grid = e.recover?.grid || {};
  if (e.sheetGrid && e.figure != null && !grid.pitch && !grid.forcePitch) {
    if (!sheetPitch.has(e.src)) sheetPitch.set(e.src, estimateGridPitch(r, r.alphaBounds(64)));
    const p = sheetPitch.get(e.src);
    if (p.x && p.y && p.confidence >= 0.25) grid = { ...grid, pitch: p };
  }
  const res = recoverFigure(r.crop(box.x, box.y, box.width, box.height), {
    ...(e.recover || {}),
    grid,
  });
  const out = { ...res, box };
  natives.set(id, out);
  return out;
}

const GROUND = 88; // the row under the soles

/** How much smaller or larger than it is traced a figure is to stand on the map (size-fits.mjs). */
export function sizeOf(id, kind) {
  if (kind === 'mounted' || kind === 'flyer') return RIDERS_OWN[id] ?? RIDERS;
  const stands = STANDS_OWN[id] ?? STANDS[kind];
  return stands ? stands / (GROUND - HEADS[id][1]) : 1;
}

export async function traceId(id, { density = DENSITY, ...opts } = {}) {
  const k = `${id}@${density}${opts.drawn ? ' as drawn' : ''}`;
  if (traces.has(k)) return traces.get(k);
  const { native, pitch } = await loadNative(id);
  const aspect = pitch && pitch.x ? pitch.y / pitch.x : 1;
  const recipe = ROSTER.sources[id];
  const fit = HEAD_FITS[id];
  const figure = fit?.figure ? { ...recipe, scaleBias: fit.figure } : recipe;
  const t = traceNative(native, figure, { density, aspect });
  if (fit) {
    const scale = t.sprite.meta.scale * fit.by;
    const small = traceNative(native, { ...recipe, scale }, { density, aspect });
    t.sprite = withHeadOf(t.sprite, small.sprite, fit);
  }
  const face = HEADS_FROM[id];
  const other = face && (await traceId(face.from, { density, drawn: true })).sprite;
  if (face) t.sprite = wearHead(t.sprite, other, face);
  if (RECOLOURS[id]) t.sprite = recolour(t.sprite, RECOLOURS[id]);
  if (REPAINTS[id]) t.sprite = repaint(t.sprite, REPAINTS[id]);
  // last of all, so what is painted and marked by hand keeps the drawing's own places
  const figureId = recipe.recolourOf ?? id;
  const by = opts.drawn ? 1 : sizeOf(figureId, recipe.kind);
  if (Math.abs(by - 1) > 0.02) {
    const head = HEADS[figureId];
    const [x, y] = face ? face.by : [];
    Object.assign(
      t,
      figureAt(t.sprite, by, {
        head,
        lines: figureId === id ? null : (await traceId(figureId, { density })).lines,
        headLines: face && headLinesOf(other, by, [head[0] - x, head[1] - y]),
      }),
    );
  }
  traces.set(k, t);
  return t;
}

/**
 * Frames for one bake entry: { idle: [Raster x4], still: Raster (idle's rest pose) }.
 * entry: { source, faction, keepMain, corrupt, identity, headband }
 */
export async function bakeFrames(entry, { density = DENSITY } = {}) {
  const t = await traceId(entry.source, { density });
  const grade = entry.faction === 'corrupted' ? unlightGrade() : entry.grade || null;
  // a recruit wears another person's hair and skin
  const marks = marksAt(PERSON_MARKS[entry.source], t.point, 1);
  const found = entry.identity ? findPerson(t.sprite, marks) : { sprite: t.sprite };
  const { swaps, ...palette } = paletteFor(
    { ...t, like: found.like },
    {
      faction: entry.faction,
      keepMain: entry.keepMain,
      keep: ROSTER.sources[entry.source]?.keep || null,
      identity: entry.identity,
      grade,
    },
  );
  let { sprite } = found;
  if (entry.identity?.band) sprite = addHeadband(sprite, marks?.brow);
  // after the band, so a circlet stays on the scalp
  if (entry.identity?.bald) sprite = makeBald(sprite, found.like);
  const painted = paint(sprite, { ramps: t.ramps, swaps });
  sprite = painted.sprite;
  palette.paint = painted.paint;
  const drawn = idleFrames(sprite).map((sp) => render(sp, palette));
  if (ROSTER.sources[entry.source]?.hooded) finishHooded(drawn, { corrupt: !!entry.corrupt });
  const idle = entry.corrupt
    ? drawn.map((img) => splitImage(img, hashString(entry.key || entry.source)))
    : drawn;
  return { idle, still: idle[0], sprite, palette, trace: t };
}

/** Every runtime bake entry (lords, classes x portrait people / factions, bosses). */
export function allEntries() {
  return bakeEntries();
}

/** A class line's people: [{ person, base: entry, promoted: entry }]. */
export function recruitEntries(baseKey = 'myrmidon', promotedKey = 'swordmaster') {
  const all = allEntries();
  return peopleForClass(baseKey).map((person) => ({
    person,
    base: all.find((e) => e.key === `${baseKey}-${person}`),
    promoted: all.find((e) => e.key === `${promotedKey}-${person}`),
  }));
}
