// unitPoses — the attack poses of the battlefield's traced sprites.
//
// The atlas ships a sprite's four idle frames. While a battle runs this cuts its attack from
// the rest pose's own pixels (src/art/spriteRig) and adds it to the sprite's texture as more
// trimmed frames, on a small canvas of their own:
//
//   pose-side-cock / -swing / -hit / -follow      a strike to the side (a sword's second blow
//                                                 adds cock2 / swing2 / hit2 / follow2)
//   pose-up-*, pose-down-*                        the same at a foe above or below
//   pose-body-hurt / -duck / -guard               what a unit does when struck at
//   smear-<set>-<pose>                            the streak the weapon leaves, a bigger cell
//                                                 with the same centre
//   pose-<arm>.<set>-*, smear-<arm>.<set>-*       a strike with another weapon than the one in
//                                                 the drawing (spriteRig/arms.js): a Hunter's
//                                                 bow is 'bow.side', an axe just thrown
//                                                 'open-axe.side'
//   pose-none                                     nothing to be seen, while a critical hit is
//                                                 drawn in the unit's place (CritMoves)
//
// A sprite may have a set drawn for it instead (spriteRig/drawnPoses.js: Edric's strike to the
// side), with two more steps, pose-side-coil and pose-side-recover.
//
// A set is built a few milliseconds at a time in the background as units stand on the map
// (warmUnitPoses, called from the idle ticker), and at once if a strike needs it first.
// Everything is dropped when the battle's scene stops. A sprite without a rig, a page not
// loaded yet or a browser without a canvas lunges in its idle frame: nothing here is needed
// for a battle to play. Never draws Math.random.
import { parseRange } from '../engine/Combat.js';
import { TRACED_PREFIX } from './battlefieldArtFlags.js';
import { fxFamilyIdForWeapon } from '../art/combatFx/fxFamilies.js';
import { sampleSprite } from './spriteSampling.js';

const ATLAS_WIDTH = 512;
/** How long a background step may work, in ms (a whole set takes several steps). */
const WARM_BUDGET_MS = 3;
const WARM_SETS = ['side', 'body'];
const THROWN = ['thrownLance', 'thrownAxe']; // effect families (combatFx/fxFamilies.js)

let engine = null;
let loading = null;
const records = new Map(); // texture -> { texture, sets: Map(set -> built | null), points, sources }
let warming = null; // { texture, set, steps }

/** Load the rig engine and its data (once). Resolves to whether poses can be built. */
export function loadUnitPoses() {
  if (typeof document === 'undefined') return Promise.resolve(false);
  loading ||= import('../art/spriteRig/index.js').then(
    (module) => {
      engine = module;
      return true;
    },
    () => {
      loading = null; // offline mid-session: the next battle tries again
      return false;
    },
  );
  return loading;
}

/** Whether a frame name is one of the poses added here (not an idle frame). */
export const isPoseFrame = (name) => String(name ?? '').startsWith('pose-');

const now = () => globalThis.performance?.now?.() ?? 0;

/** The sprite's rest pose as a whole cell of packed pixels, or null. */
function restPixels(texture) {
  const frame = texture.get('idle0');
  const image = frame?.source?.image;
  if (!image || frame.name !== 'idle0') return null;
  const w = frame.realWidth;
  const h = frame.realHeight;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const { cutX, cutY, cutWidth, cutHeight, x, y } = frame;
  ctx.drawImage(image, cutX, cutY, cutWidth, cutHeight, x, y, cutWidth, cutHeight);
  return { w, h, px: new Uint32Array(ctx.getImageData(0, 0, w, h).data.buffer) };
}

function openRig(texture, arm = null) {
  const key = texture.key.slice(TRACED_PREFIX.length);
  const rig = engine.rigFor(key);
  const rest = rig && restPixels(texture);
  return rest
    ? engine.rigSprite(rest, rig, { split: key.endsWith('-corrupt') ? key : null, arm })
    : null;
}

/** The poses drawn for this sprite's set, in place of the rig's, or null. */
function drawnSet(texture, set) {
  const drawn = engine.drawnFor(texture.key.slice(TRACED_PREFIX.length));
  return drawn?.has(set) ? drawn : null;
}

/** Shelf-pack trimmed pictures on one canvas `ATLAS_WIDTH` wide. */
function pack(pictures) {
  let x = 0;
  let y = 0;
  let shelf = 0;
  for (const p of pictures) {
    if (x && x + p.box.w > ATLAS_WIDTH) {
      x = 0;
      y += shelf + 1;
      shelf = 0;
    }
    p.at = [x, y];
    x += p.box.w + 1;
    shelf = Math.max(shelf, p.box.h);
  }
  return y + shelf;
}

function paint(ctx, { img, box, at }) {
  const out = ctx.createImageData(box.w, box.h);
  const px = new Uint32Array(out.data.buffer);
  for (let row = 0; row < box.h; row++) {
    const from = (box.y + row) * img.w + box.x;
    px.set(img.px.subarray(from, from + box.w), row * box.w);
  }
  ctx.putImageData(out, at[0], at[1]);
}

/** Add drawn pictures to the sprite's texture as frames on a source of their own. */
function addFrames(record, pictures) {
  const { texture } = record;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_WIDTH;
  canvas.height = pack(pictures);
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  for (const p of pictures) paint(ctx, p);
  const TextureSource = texture.source[0].constructor;
  const source = new TextureSource(texture, canvas, canvas.width, canvas.height);
  sampleSprite(source);
  const index = texture.source.push(source) - 1;
  record.sources.push(source);
  for (const { name, also = [], img, box, at, cell } of pictures) {
    // a drawn pose may reach outside its sprite's cell: its corner can be negative
    const [w, h, x, y] = cell ?? [img.w, img.h, box.x, box.y];
    for (const each of [name, ...also]) {
      const frame = texture.add(each, index, at[0], at[1], box.w, box.h);
      frame?.setTrim(w, h, x, y, box.w, box.h);
      record.frames.push(each);
    }
  }
  return true;
}

/** Build a set that was drawn for the sprite, yielding between pictures as buildSet does. */
function* buildDrawnSet(record, set, drawn) {
  const rest = record.texture.get('idle0');
  const [w, h] = [rest.realWidth, rest.realHeight];
  const pictures = new Map(); // one picture may stand for several names
  const keep = (id, name, make) => {
    if (pictures.has(id)) return void pictures.get(id)?.also.push(name);
    pictures.set(id, make());
  };
  for (const name of drawn.names(set)) {
    const pose = drawn.pose(set, name);
    record.points.set(`${set}-${name}`, pose.weapon.tip);
    keep(`pose ${drawn.realName(set, name)}`, `pose-${set}-${name}`, () => ({
      name: `pose-${set}-${name}`,
      also: [],
      img: pose.img,
      box: { x: 0, y: 0, w: pose.img.w, h: pose.img.h },
      cell: [w, h, pose.x, pose.y],
    }));
    keep(`smear ${drawn.realName(set, name)}`, `smear-${set}-${name}`, () => {
      const img = drawn.smear(set, name, w);
      const box = img && engine.boundsOf(img);
      return box ? { name: `smear-${set}-${name}`, also: [], img, box } : null;
    });
    yield;
  }
  const made = addFrames(record, [...pictures.values()].filter(Boolean));
  record.sets.set(set, made ? set : null);
  return true;
}

/** A set's name when the weapon in hand is not the one in the drawing. */
const armedSet = (set, arm) => (arm && set !== 'body' ? `${arm}.${set}` : set);

/** Build one set, yielding between pictures so the work can be spread over frames. */
function* buildSet(record, set) {
  const [way, arm = null] = set.split('.').reverse();
  const drawn = arm ? null : drawnSet(record.texture, way);
  if (drawn) return yield* buildDrawnSet(record, set, drawn);
  const held = arm && engine.heldBy(arm);
  const sprite = openRig(record.texture, held);
  if (!sprite) return false;
  const real = armedSet(sprite.resolve(way), arm);
  if (real !== set) {
    // breath and the like strike the same way in every direction
    if (!record.sets.has(real)) yield* buildSet(record, real);
    record.sets.set(set, record.sets.get(real) ?? null);
    return true;
  }
  yield;
  const kind = held?.kind ?? poseKind(record);
  const pictures = [];
  const marks = {};
  const keep = (name, img) => {
    const box = img && engine.boundsOf(img);
    if (box) pictures.push({ name, img, box });
  };
  for (const name of sprite.names(way)) {
    const drawn = sprite.pose(way, name);
    marks[name] = drawn.weapon;
    keep(`pose-${set}-${name}`, drawn.img);
    yield;
    if (set !== 'body') keep(`smear-${set}-${name}`, sprite.smear(name, marks));
    // An arrow or a spell leaves from the hand; anything else strikes with its far end.
    const at = ['bow', 'tome'].includes(kind) ? drawn.weapon?.grip : drawn.weapon?.tip;
    if (at) record.points.set(`${set}-${name}`, at);
    yield;
  }
  record.sets.set(set, pictures.length && addFrames(record, pictures) ? set : null);
  return true;
}

function recordOf(texture) {
  let record = records.get(texture);
  if (!record) {
    record = { texture, sets: new Map(), points: new Map(), sources: [], frames: [] };
    records.set(texture, record);
  }
  return record;
}

const posable = (graphic) =>
  Boolean(engine) &&
  typeof document !== 'undefined' &&
  graphic?.texture?.key?.startsWith?.(TRACED_PREFIX) === true;

/** Run a set's work: until done, or until `budget` ms have gone. True when done. */
function run(record, set, steps, budget = Infinity) {
  const start = now();
  try {
    for (;;) {
      if (steps.next().done) break;
      if (now() - start >= budget) return false;
    }
  } catch (err) {
    console.warn('[unitPoses] poses unavailable:', err?.message || err);
  }
  if (!record.sets.has(set)) record.sets.set(set, null);
  return true;
}

/**
 * The frame name of a pose for a unit's sprite, building its set now if it must (`ready`:
 * only a set built already; `arm`: as handOf gives it). Null when the sprite has none (the
 * unit keeps its frame).
 */
export function poseFrame(graphic, way, name, { kind = 'pose', ready = false, arm = null } = {}) {
  if (!posable(graphic)) return null;
  const set = armedSet(way, arm);
  const record = recordOf(graphic.texture);
  if (!record.sets.has(set)) {
    if (ready) return null;
    const begun = warming?.record === record && warming.set === set;
    const steps = begun ? warming.steps : buildSet(record, set);
    if (begun) warming = null;
    run(record, set, steps);
  }
  const real = record.sets.get(set);
  const frame = real && `${kind}-${real}-${name}`;
  return frame && graphic.texture.has(frame) ? frame : null;
}

/** A frame of this sprite with nothing on it, or null (a sprite that has no poses). */
export function hiddenFrame(graphic) {
  const texture = graphic?.texture;
  if (!texture?.key?.startsWith?.(TRACED_PREFIX) || typeof document === 'undefined') return null;
  const name = 'pose-none';
  if (!texture.has(name)) {
    const { realWidth: w, realHeight: h } = texture.get('idle0');
    const box = { x: 0, y: 0, w: 1, h: 1 };
    const img = { w: 1, h: 1, px: new Uint32Array(1) };
    addFrames(recordOf(texture), [{ name, img, box, cell: [w, h, 0, 0] }]);
  }
  return texture.has(name) ? name : null;
}

/**
 * Where the weapon's point is in a pose already built (the hand on a bow or a book), from the
 * sprite's own position and as it faces now. Null for a pose or a body without one.
 */
export function posePoint(graphic, way, name, arm = null) {
  const set = armedSet(way, arm);
  const record = posable(graphic) && records.get(graphic.texture);
  const at = record && record.points.get(`${record.sets.get(set)}-${name}`);
  if (!at) return null;
  const { frame, originX = 0.5, originY = 0.5, scaleX, scaleY, flipX } = graphic;
  const x = (at[0] - originX * frame.realWidth) * scaleX;
  return { x: flipX ? -x : x, y: (at[1] - originY * frame.realHeight) * scaleY };
}

/**
 * What a unit's sprite takes in its hand to strike with `weapon`, or null for what it is drawn
 * with. `thrown`: once an axe or a lance that can be thrown has left the hand.
 */
export function handOf(graphic, weapon, { thrown = false } = {}) {
  const rig = weapon && rigOf(graphic);
  if (!rig) return null;
  const flies = thrown && THROWN.includes(fxFamilyIdForWeapon(weapon, { distance: 2 }));
  return (flies ? engine.armThrown : engine.armFor)(rig, weapon.type);
}

/** Whether a weapon's range reaches past the next tile. */
export const canThrow = (range) => Boolean(range) && parseRange(String(range)).max > 1;

/** How a sprite's body strikes ('sword', 'staff', 'tome' ...), or null while unknown. */
export function poseKind(graphic) {
  if (!posable(graphic)) return null;
  return engine.rigFor(graphic.texture.key.slice(TRACED_PREFIX.length))?.pose ?? null;
}

/** A sprite's body record (spriteRig/rigs.json), or null while unknown. */
export const rigOf = (graphic) =>
  posable(graphic) ? engine.rigFor(graphic.texture.key.slice(TRACED_PREFIX.length)) : null;

/** The rig of a sprite with another weapon in its hand, for pictures of one's own (arms.js). */
export const openRigOf = (graphic, arm) =>
  posable(graphic) ? openRig(graphic.texture, arm) : null;

/**
 * The sets a unit may need, soonest first: its strike with the weapon in its hand and `sets`,
 * then an ally's other weapons (the player picks one just before the blow) and the empty hand
 * of what can be thrown.
 */
function* setsOf({ graphic, weapon, faction, inventory }, sets, rest) {
  const arm = handOf(graphic, weapon);
  if (!rest) return yield* sets.map((set) => armedSet(set, arm));
  const carried = faction === 'player' ? (inventory ?? []) : [];
  for (const each of [weapon, ...carried].filter(Boolean)) {
    yield armedSet('side', handOf(graphic, each));
    if (canThrow(each.range)) yield armedSet('side', handOf(graphic, each, { thrown: true }));
  }
}

/** The next set to build for these units: { record, set }, or null when all are there. */
function nextSet(units, sets) {
  const seen = units.filter((u) => u?.graphic?.visible !== false && posable(u?.graphic));
  const passes = [
    ...sets.map((set) => [[set], false]),
    ...(sets === WARM_SETS ? [[sets, true]] : []),
  ];
  for (const [which, rest] of passes)
    for (const unit of seen) {
      const record = recordOf(unit.graphic.texture);
      for (const set of setsOf(unit, which, rest))
        if (!record.sets.has(set)) return { record, set };
    }
  return null;
}

/** One background step: a few milliseconds of the next pose set these units will need. */
export function warmUnitPoses(units, sets = WARM_SETS) {
  if (!engine) return false;
  if (!warming) {
    const next = nextSet(units, sets);
    if (next) warming = { ...next, steps: buildSet(next.record, next.set) };
  }
  if (!warming) return false;
  if (run(warming.record, warming.set, warming.steps, WARM_BUDGET_MS)) warming = null;
  return true;
}

/** Free every pose built so far (the battle's scene is stopping). */
export function releaseUnitPoses() {
  warming = null;
  for (const { texture, sources, frames } of records.values()) {
    if (!texture.manager) continue; // the texture went first and took its sources with it
    for (const name of frames) texture.remove(name);
    for (const source of sources) {
      const at = texture.source.indexOf(source);
      if (at > 0) texture.source.splice(at, 1);
      source.destroy();
    }
  }
  records.clear();
}
