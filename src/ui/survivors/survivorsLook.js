// survivorsLook.js — how Darkest Before Dawn's night is lit and marked (pure, no Phaser, no
// DOM): the night's colour over the ground, the softer colour the units take so they stand out
// of it, the lane a boss's charge will run, where a damage number floats, and how loud the
// low-HP warning is. SurvivorsScene draws with these.

// The night's colour, multiplied over the ground: dusk, deepest just before dawn, then dawn.
const NIGHT_STOPS = [
  { t: 0, color: [96, 108, 150] },
  { t: 0.88, color: [42, 50, 86] },
  { t: 0.94, color: [150, 110, 120] },
  { t: 1, color: [255, 236, 214] },
];

function nightRgb(share) {
  const s = Math.max(0, Math.min(1, Number(share) || 0));
  let a = NIGHT_STOPS[0];
  let b = NIGHT_STOPS[NIGHT_STOPS.length - 1];
  for (let i = 0; i < NIGHT_STOPS.length - 1; i++)
    if (s >= NIGHT_STOPS[i].t && s <= NIGHT_STOPS[i + 1].t) {
      a = NIGHT_STOPS[i];
      b = NIGHT_STOPS[i + 1];
      break;
    }
  const k = b.t > a.t ? (s - a.t) / (b.t - a.t) : 1;
  return a.color.map((v, i) => Math.round(v + (b.color[i] - v) * k));
}

const pack = ([r, g, b]) => (r << 16) | (g << 8) | b;

/** The ground's multiply colour at `share` of the night (0..1). */
export function nightColor(share) {
  return pack(nightRgb(share));
}

/**
 * The tint a unit takes at `share` of the night: the night's colour lifted `lift` of the way to
 * white, so foes and the lord read against the dark ground yet still sit in the same night.
 * 0 is the ground's own colour, 1 is no tint.
 */
export function unitTint(share, lift = 0.6) {
  const k = Math.max(0, Math.min(1, lift));
  return pack(nightRgb(share).map((v) => Math.round(v + (255 - v) * k)));
}

/**
 * The lane a charging boss will run, for its warning on the ground: from where it stands along
 * the direction it locked at windup, as far as the dash carries it. Null unless it is winding
 * up or dashing. `strength` (0..1) grows through the windup so the lane fills before it goes.
 */
export function chargeLane(enemy) {
  const charge = enemy?.boss?.charge;
  if (!charge || (enemy.state !== 'windup' && enemy.state !== 'dash')) return null;
  const dx = Number(enemy.dashX) || 0;
  const dy = Number(enemy.dashY) || 0;
  const len = Math.hypot(dx, dy);
  if (!len) return null;
  const ux = dx / len;
  const uy = dy / len;
  const reach = enemy.speed * charge.dashSpeedScale * charge.dashSec;
  const windupLeft = enemy.state === 'windup' ? Math.max(0, enemy.timer) : 0;
  const strength =
    enemy.state === 'dash' ? 1 : 1 - Math.min(1, windupLeft / Math.max(1e-6, charge.windupSec));
  return {
    x0: enemy.x,
    y0: enemy.y,
    x1: enemy.x + ux * reach,
    y1: enemy.y + uy * reach,
    width: (enemy.r || 12) * 2.4,
    strength,
  };
}

/**
 * Where a damage number floats over a foe: a small sideways step that changes with each hit
 * (a hash of the foe and a count, never Math.random), so a crowd's numbers don't print over
 * each other. Returns { dx, dy } in world px.
 */
export function numberOffset(id, n) {
  let h = (Math.imul((id | 0) ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(n | 0, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  const dx = ((h & 0xff) / 255 - 0.5) * 20;
  const dy = (((h >>> 8) & 0xff) / 255) * -8;
  return { dx: Math.round(dx), dy: Math.round(dy) };
}

/** The low-HP warning's strength: 0 above `from` of max HP, rising to 1 at 1 HP. */
export function lowHpWarning(hp, maxHp, from = 0.3) {
  if (!(maxHp > 0) || hp <= 0) return 0;
  const share = hp / maxHp;
  if (share >= from) return 0;
  return Math.min(1, (from - share) / from + 0.25);
}

/**
 * Where to point at something off the screen: the spot on the edge of `view` (a rectangle
 * `{ x, y, width, height }` in world px, already inset from the screen's edge and its HUD) on
 * the line from the view's centre to `target`, and the angle that points along that line.
 * Null while the target is inside the view.
 */
export function edgePointer(view, target) {
  const cx = view.x + view.width / 2;
  const cy = view.y + view.height / 2;
  const dx = target.x - cx;
  const dy = target.y - cy;
  const hw = view.width / 2;
  const hh = view.height / 2;
  if (Math.abs(dx) <= hw && Math.abs(dy) <= hh) return null;
  // the largest k with (k·dx, k·dy) inside the half-extents
  const k = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return { x: cx + dx * k, y: cy + dy * k, angle: Math.atan2(dy, dx) };
}
