// arms — a sword, an axe, a lance and a bow to put in any fighter's hand (pure).
//
// A map sprite has one weapon drawn into it, and a class may use two or three. These four were
// cut from the sprites that hold them (arms.json, tools/art/crit-poses/arms.mjs);
// `rigSprite(rest, rig, { arm })` draws a body with one of them in place of its own.
import ARMS from './arms.json';
import { packRgba } from './rigPixels.js';

const SPELLS = ['Tome', 'Light'];
const HELD = { Sword: 'sword', Axe: 'axe', Lance: 'lance', Bow: 'bow' };
/**
 * Bodies drawn with nothing in the hand, whatever they fight with (a body's `source` in
 * rigs.json), and where in its picture the hand that takes the weapon is.
 */
const EMPTY_HANDS = {
  thief_a: [86, 70],
  thief_b: [86, 70],
  thief_e: [86, 70],
  dancer_a: [81, 41],
  dancer_b: [80, 41],
  dancer_e: [83, 41],
  wyvern_rider_e: [66, 50],
  rowan__black_banner: [68, 46],
  cael_promoted__old_guard: [56, 58],
  voss__winter_ranger: [78, 58],
  voss_promoted__winter_ranger: [78, 63],
};
const isEmpty = (rig) => Object.hasOwn(EMPTY_HANDS, rig.source ?? '');

/** Where a body holds what it takes up. */
export const handAt = (rig) => EMPTY_HANDS[rig.source] ?? rig.grip ?? rig.cast;

/**
 * What a sprite has to take in its hand to fight with this weapon: null for its own, 'none'
 * for a spell, or one of the four below.
 * @param {object|null} rig its record in rigs.json
 */
export function armFor(rig, weaponType) {
  if (!rig) return null;
  const empty = isEmpty(rig);
  const armed = !['tome', 'staff'].includes(rig.pose);
  // claws, or a weapon that was never told from the body
  if (armed && !rig.grip && !empty) return null;
  if (SPELLS.includes(weaponType)) return armed ? 'none' : null;
  const held = HELD[weaponType] ?? null;
  return held === rig.pose && !empty ? null : held;
}

/** The arm as rigSprite takes it. 'open-axe' is the hand an axe has just left. */
export function heldBy(arm) {
  if (arm === 'none') return { kind: 'tome' };
  return arm?.startsWith('open-') ? { kind: arm.slice(5) } : armOf(arm);
}

/** What this sprite's hand holds once its axe or its lance is thrown: nothing. Else as armFor. */
export function armThrown(rig, weaponType) {
  const arm = armFor(rig, weaponType);
  // a weapon that was never told from the body cannot leave it
  if (!['Axe', 'Lance'].includes(weaponType) || (!arm && !rig?.grip)) return arm;
  return `open-${HELD[weaponType]}`;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const INK = '#14101c';
const made = new Map();

/** One of them: { kind, pts: [[x, y, packed colour, '#rrggbb']] from the grip, tip }, or null. */
export function armOf(kind) {
  if (!Object.hasOwn(ARMS, kind ?? '')) return null;
  if (!made.has(kind)) {
    const { grip, tip, colours, rows } = ARMS[kind];
    const ink = colours.map((hex) => {
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
      return [packRgba(r, g, b), `#${hex}`];
    });
    const pts = [];
    rows.forEach((row, y) =>
      [...row].forEach((c, x) => {
        if (c !== '.') pts.push([x - grip[0], y - grip[1], ...ink[LETTERS.indexOf(c)]]);
      }),
    );
    made.set(kind, { kind, pts, tip: [tip[0] - grip[0], tip[1] - grip[1]] });
  }
  return made.get(kind);
}

/**
 * Draw one in the air on a canvas: its middle at (x, y), its point towards `angle`, with the
 * dark line every sprite has.
 */
export function drawArm(ctx, kind, x, y, angle, { alpha = 1, colour = null } = {}) {
  const arm = armOf(kind);
  if (!arm || alpha <= 0) return;
  const { look, mid, size } = (arm.air ||= airborne(arm.pts));
  // it is cut from a map sprite, so it has a sprite's size already (critMoves/scaled.js)
  const { raw = ctx, by = 1 } = ctx;
  const [left, top] = [Math.round(x * by), Math.round(y * by)];
  const rot = angle - Math.atan2(arm.tip[1], arm.tip[0]);
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  const r = size >> 1;
  const at = (dx, dy) => {
    const px = Math.round(mid[0] + dx * c + dy * s);
    const py = Math.round(mid[1] - dx * s + dy * c);
    return px < 0 || py < 0 || px >= size || py >= size ? null : look[py * size + px];
  };
  ctx.globalAlpha = alpha;
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const hex = at(dx, dy);
      const edge = !hex && (at(dx - 1, dy) || at(dx + 1, dy) || at(dx, dy - 1) || at(dx, dy + 1));
      if (!hex && !edge) continue;
      raw.fillStyle = colour ?? hex ?? INK;
      raw.fillRect(left + dx, top + dy, 1, 1);
    }
  ctx.globalAlpha = 1;
}

/** A weapon's colours on a square that holds it turned any way, and where its middle is there. */
function airborne(pts) {
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const half = Math.ceil(Math.max(...pts.map(([x, y]) => Math.hypot(x - mx, y - my)))) + 1;
  const size = half * 2 + 1;
  const [left, top] = [Math.floor(mx) - half, Math.floor(my) - half];
  const look = Array(size * size).fill(null);
  for (const [x, y, , hex] of pts) look[(y - top) * size + x - left] = hex;
  return { look, mid: [mx - left, my - top], size };
}
