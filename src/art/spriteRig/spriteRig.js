// spriteRig — new poses for a map sprite, cut from the pixels it already has (pure).
//
// `rigSprite(rest, rig)` takes a sprite's rest picture and its rig record (rigs.json, made
// by tools/art/sprite-trace) and returns `pose(set, name)`: the picture in that pose and
// where its weapon ended, and `smear(name, marks)`: the streak the weapon leaves on its way
// there. See rigPixels.js for the pixel work and rigPoses.js for the poses themselves.
import {
  splitOutline,
  learnInk,
  drawOutline,
  restoreInkColouredFill,
  cloneImage,
  closeBehind,
  mendHoles,
  poseBody,
  leanAt,
  streamCloth,
  placeWeapon,
  dropSpecks,
  tiltFront,
  boundsOf,
  pixelAt,
  packRgba,
} from './rigPixels.js';
import { posesFor, scaledPose, resolveSet, SMEARS, SMEAR_STYLE } from './rigPoses.js';
import { smearBetween } from './smear.js';
import { handAt } from './arms.js';
import { mendSplit, splitAgain } from './corruption.js';

const DEG = Math.PI / 180;
// A string, an arrow and a flare of light: the traced sprites' own house colours
const STRING = packRgba(221, 208, 189);
const SHAFT = packRgba(147, 140, 85);
const HEAD = packRgba(244, 236, 219);
const FLARE = [packRgba(255, 240, 189), packRgba(243, 203, 108), packRgba(220, 160, 68)];

/** Runs [gap, length, ...] back to pixel indices. */
export function indicesOf(runs = []) {
  const out = [];
  let at = 0;
  for (let k = 0; k < runs.length; k += 2) {
    at += runs[k];
    for (let n = 0; n < runs[k + 1]; n++) out.push(at++);
  }
  return out;
}

/** The short way round from one direction to another. */
function turnBetween(from, to) {
  let d = to - from;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** The body's front edge around a row (every figure faces right). */
function frontAt(fill, row) {
  let front = 0;
  for (let y = row - 2; y <= row + 2; y++)
    for (let x = fill.w - 1; x > front; x--) if (pixelAt(fill, x, y)) front = x;
  return front;
}

function drawLine(img, [x0, y0], [x1, y1], c) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let k = 0; k <= n; k++) {
    const x = Math.round(x0 + ((x1 - x0) * k) / n);
    const y = Math.round(y0 + ((y1 - y0) * k) / n);
    if (x >= 0 && y >= 0 && x < img.w && y < img.h) img.px[y * img.w + x] = c;
  }
}

function drawFlare(img, [x, y], size) {
  drawLine(img, [x - size, y], [x + size, y], FLARE[2]);
  drawLine(img, [x, y - size], [x, y + size], FLARE[2]);
  if (size > 1) {
    drawLine(img, [x - 1, y], [x + 1, y], FLARE[1]);
    drawLine(img, [x, y - 1], [x, y + 1], FLARE[1]);
  }
  drawLine(img, [x, y], [x, y], FLARE[0]);
}

/** A weapon of arms.js as rigSprite keeps one, gripped at (gx, gy). */
function heldArm(arm, [gx, gy], w, h) {
  const pts = arm.pts.map(([x, y, c]) => [x + gx, y + gy, c]);
  const inside = pts.filter(([x, y]) => x >= 0 && y >= 0 && x < w && y < h);
  return {
    pts: inside.map(([x, y]) => [x, y]),
    map: new Map(inside.map(([x, y, c]) => [y * w + x, c])),
    grip: [gx, gy],
    angle: Math.atan2(arm.tip[1], arm.tip[0]),
    reach: Math.hypot(...arm.tip),
    bare: 0,
  };
}

/** A weapon's pixels and the bare ink round them: the outline of a point too thin to have a fill. */
function withInk(weapon, bare, w) {
  const own = new Set(weapon);
  const touches = (i) =>
    [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1].some((step) => own.has(i + step));
  const ends = bare.filter((i) => !own.has(i) && touches(i));
  return [...weapon, ...ends];
}

/**
 * @param {{w:number,h:number,px:Uint32Array}} drawn the sprite's rest picture
 * @param {object} rig its body's record from rigs.json
 * @param {object} options `split`: a corrupted sprite's own key; `arm`: a weapon (arms.js) to
 *   hold in place of its own, or { kind } alone for empty hands that move as that kind does
 */
export function rigSprite(drawn, rig, { split = null, arm = null } = {}) {
  const kind = arm?.kind ?? rig.pose;
  const rest = split ? mendSplit(drawn, split) : drawn;
  const { fill, inks, bare } = splitOutline(rest);
  const ink = learnInk(rest, fill, inks);
  restoreInkColouredFill(rest, fill, ink);
  const { w, h } = rest;
  // how much bigger these sprites are drawn than the px the poses are written in
  const k = (rig.density || 1.5) / 1.5;
  const [top, waist, foot, cx] = rig.body;
  const base = cloneImage(fill);
  let weapon = null;
  const own = withInk(indicesOf(rig.weapon), bare, w).filter((i) => fill.px[i]);
  if (rig.grip && own.length) {
    const map = new Map(own.map((i) => [i, fill.px[i]]));
    const dx = rig.tip[0] - rig.grip[0];
    const dy = rig.tip[1] - rig.grip[1];
    weapon = {
      pts: own.map((i) => [i % w, (i / w) | 0]),
      map,
      grip: rig.grip,
      angle: Math.atan2(dy, dx),
      reach: Math.hypot(dx, dy),
      bare: rig.bare || 0,
    };
    for (const i of own) base.px[i] = 0;
    for (const i of withInk(indicesOf(rig.gone), bare, w)) base.px[i] = 0;
    closeBehind(base, rest, own, Math.round(8 * k));
    mendHoles(base);
  }
  // a taken-up bow goes in the hand towards the foe, where the archers hold theirs, and a lance,
  // which is as long as the picture is wide, no further from the middle than the soldiers'
  const armHand = ({ kind: held }) => {
    const [x, y] = handAt(rig).map(Math.round);
    if (held === 'lance') return [Math.round(Math.min(cx + 3 * k, Math.max(cx - 6 * k, x))), y];
    if (held !== 'bow') return [x, y];
    const row = Math.round(waist - 6 * k);
    return [Math.round(Math.min(frontAt(base, row) + 2 * k, cx + 13 * k)), row];
  };
  if (arm) {
    dropSpecks(base, 24); // what a shattered sprite's own weapon leaves in the air
    weapon = arm.pts ? heldArm(arm, armHand(arm), w, h) : null;
  }
  let still = null;
  if (rig.still) {
    still = new Uint8Array(w * h);
    for (const i of indicesOf(rig.still)) still[i] = 1;
  }
  const body = { top, waist, foot, cx, still };
  // where the hand ends when a blow carries it across the body
  const front = weapon ? Math.min(frontAt(base, weapon.grip[1]) - 3 * k, cx + 7 * k) : 0;
  const width = boundsOf(base) || { x: 0, w };
  const finished = (img) => (split ? splitAgain(img, split) : img);
  const riseAt = (rise, x) =>
    Math.round(rise * Math.max(0, Math.min(1.2, (x - width.x) / Math.max(1, width.w))));

  function draw(spec) {
    const lean = spec.lean || 0;
    const crouch = spec.crouch || 0;
    let img = poseBody(base, body, {
      lean,
      crouch,
      stride: rig.rider ? 0 : spec.stride || 0,
    });
    streamCloth(img, body, rig.loose || [], spec.stream || 0, crouch);
    let mark = null;
    const held = (row) => [leanAt(body, lean, row), row < waist ? crouch : 0];
    if (weapon) {
      const [gx, gy] = weapon.grip;
      const [dx, dy] = held(gy);
      // a taken-up weapon stays with the drawn hand, which does not move: no reaching up, and
      // in the saddle it comes round only to the rider's other side, over the mount's neck
      const most = arm ? 3 * k : Infinity;
      const [hx, hy] = (spec.hand || [0, 0]).map((v) => Math.max(-most, Math.min(most, v)));
      const reach = arm && rig.rider ? Math.round(cx + 4 * k) : front;
      const across = Math.max(0, reach - gx);
      const forward = across * (spec.front || 0);
      const over = arm && rig.rider && across ? Math.round(7 * k * (spec.front || 0)) : 0;
      const aimed = spec.aim !== undefined;
      // a blade half hidden by a head stays behind it until it is swung
      const rot = aimed
        ? turnBetween(weapon.angle, spec.aim * DEG)
        : weapon.bare
          ? 0
          : (spec.turn || 0) * DEG;
      mark = placeWeapon(img, aimed ? weapon : { ...weapon, bare: 0 }, {
        rot,
        dx: Math.round(dx + hx + forward),
        dy: Math.round(dy + hy - over),
        along: spec.along || 0,
      });
      dropSpecks(img);
      if (spec.draw !== undefined) drawBow(img, spec.draw, rot, [dx, dy]);
    }
    const [castX, castY] = rig.cast;
    const [cdx, cdy] = held(castY);
    const [hx, hy] = spec.hand || [0, 0];
    const cast = [castX + cdx + hx + Math.round(2 * k), castY + cdy + hy];
    if (spec.flare) {
      const at = kind === 'staff' && mark ? mark.tip.map(Math.round) : cast;
      drawFlare(img, at, spec.flare);
    }
    if (rig.rider && spec.rise) {
      img = tiltFront(img, spec.rise, width.x, width.x + width.w);
      if (mark)
        for (const end of ['grip', 'tip'])
          mark[end] = [mark[end][0], mark[end][1] - riseAt(spec.rise, mark[end][0])];
    }
    return { img: finished(drawOutline(img, ink)), weapon: mark, cast };
  }

  // the string and arrow turn with the bow about the hand that holds it
  function drawBow(img, drawn, rot, [dx, dy]) {
    const [gx, gy] = weapon.grip;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const at = ([x, y]) => [
      gx + (x - gx) * c - (y - gy) * s + dx,
      gy + (x - gx) * s + (y - gy) * c + dy,
    ];
    const byRow = [...weapon.pts].sort((p, q) => p[1] - q[1]);
    const upper = at(byRow[0]);
    const lower = at(byRow[byRow.length - 1]);
    if (!drawn) return drawLine(img, upper, lower, STRING);
    const hand = at([gx - 13 * k, gy - 2 * k]);
    drawLine(img, upper, hand, STRING);
    drawLine(img, lower, hand, STRING);
    drawLine(img, hand, at([gx + 4 * k, gy - 2 * k]), SHAFT);
    drawLine(img, at([gx + 5 * k, gy - 2 * k]), at([gx + 7 * k, gy - 2 * k]), HEAD);
  }

  const specs = (set) => posesFor(kind, set);

  /** One pose, drawn: { img, weapon: where it ended or null, cast }. */
  const pose = (set, name) => (specs(set)[name] ? draw(scaledPose(specs(set)[name], k)) : null);

  /**
   * The streak the weapon leaves on its way into a pose, or null (a bow, a tome, claws).
   * `marks` holds the `weapon` of the poses already drawn, by name.
   */
  function smear(name, marks) {
    const between = SMEARS[name];
    const style = SMEAR_STYLE[kind];
    return between && style
      ? smearBetween(w, marks[between[0]], marks[between[1]], style, k)
      : null;
  }

  return {
    rig,
    size: w,
    rest: () => finished(drawOutline(fill, ink)),
    resolve: (set) => resolveSet(kind, set),
    names: (set) => Object.keys(specs(set)),
    pose,
    smear,
  };
}
