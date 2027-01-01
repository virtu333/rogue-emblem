// arms — a sword, an axe, a lance and a bow to put in any fighter's hand (pure).
//
// A map sprite has one weapon drawn into it, and a class may use two or three. These four were
// cut from the sprites that hold them (arms.json, tools/art/crit-poses/arms.mjs);
// `rigSprite(rest, rig, { arm })` draws a body with one of them in place of its own.
import ARMS from './arms.json';
import { packRgba } from './rigPixels.js';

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
      ctx.fillStyle = colour ?? hex ?? INK;
      ctx.fillRect(Math.round(x) + dx, Math.round(y) + dy, 1, 1);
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
