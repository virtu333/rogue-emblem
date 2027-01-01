// threadbindModel.js — what Sera's threads look like, as whole pixels (pure: no Phaser, no
// clock, no RNG). `ThreadbindController` draws it (docs/specs/threadbind.md §5).
//
// Two shapes. The BINDING is worn by a held foe: two loops of gold round the body, each half
// in front of it and half behind, and two tethers down to the ground it has been lifted off.
// A STRAND runs from Sera's hand to a foe while she casts: it reaches out loose, pulls taut
// when it catches, falls slack when it misses.
//
// Every shape is returned as runs `[x, y, width, shade]` so a loop costs a few dozen
// rectangles. Shades index THREAD_SHADES; ink is the dark edge that keeps gold legible on snow,
// sand and grass alike.

/** ink, shadowed gold, gold, light, glint. */
export const THREAD_SHADES = Object.freeze([0x1c1009, 0x9a6420, 0xdba03a, 0xf6d682, 0xfff6d8]);
/** The Lieutenant's threads, on the army: the same five steps in red. */
export const RED_THREAD_SHADES = Object.freeze([0x14060a, 0x6e1a28, 0xdb3a48, 0xf58a86, 0xffe3da]);
const [INK, DEEP, GOLD, LIGHT, GLINT] = [0, 1, 2, 3, 4];

/** Times in ms at Normal speed (utils/combatTiming scales them). */
export const THREAD_TIMING = Object.freeze({
  reach: 300, // hand to foe
  stagger: 40, // between one strand and the next
  taut: 380, // the foes hang before her hand lets go
  letGo: 200, // a strand drawn off, or fallen
  rise: 240, // a caught foe leaves the ground
  drop: 200, // and comes back down
  burn: 320, // the binding burns at the start of the foes' phase
});

export const THREAD_LIFT = 5;
const BOB_MS = 2200;
const GLINT_MS = 1500;

const clamp01 = (n) => Math.min(1, Math.max(0, n));

/** How high (px) a held foe hangs, `ms` after it was caught. */
export function liftAt(ms, { rise = THREAD_TIMING.rise, still = false } = {}) {
  if (still) return THREAD_LIFT;
  const u = clamp01(ms / rise);
  if (u < 1) {
    // Snatched up, a touch too far, then settled.
    const k = 1 - (1 - u) ** 3;
    return Math.round(THREAD_LIFT * k + 2 * Math.sin(Math.PI * u));
  }
  return THREAD_LIFT + (Math.sin(((ms - rise) / BOB_MS) * Math.PI * 2) > 0.3 ? 1 : 0);
}

/** How high it still is `ms` after the threads let go, from `lift`. */
export function dropAt(ms, lift, { drop = THREAD_TIMING.drop, still = false } = {}) {
  if (still) return 0;
  const u = clamp01(ms / drop);
  return Math.round(lift * (1 - u * u));
}

/** Collects single pixels (last one wins) and gives them back as horizontal runs, ink first. */
class Pixels {
  constructor() {
    this.at = new Map();
  }

  set(x, y, shade) {
    this.at.set(`${x},${y}`, [x, y, shade]);
  }

  /** `edges`: the sides of the gold that are inked. */
  runs(edges) {
    const lit = [...this.at.values()];
    const inked = new Map();
    for (const [x, y] of lit)
      for (const [dx, dy] of edges) {
        const key = `${x + dx},${y + dy}`;
        if (!this.at.has(key)) inked.set(key, [x + dx, y + dy, INK]);
      }
    return [...merge([...inked.values()]), ...merge(lit)];
  }
}

// A strand crosses open ground and is inked all round; the binding lies on a small figure, so
// only its lower edge is: the foe has to stay readable through it.
const BELOW = [[0, 1]];
const ROUND = [
  [0, 1],
  [1, 0],
  [-1, 0],
  [0, -1],
];

function merge(pixels) {
  pixels.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const runs = [];
  for (const [x, y, shade] of pixels) {
    const last = runs.at(-1);
    if (last && last[1] === y && last[3] === shade && last[0] + last[2] === x) last[2]++;
    else runs.push([x, y, 1, shade]);
  }
  return runs;
}

/** Every pixel of a line from a to b, `visit(x, y, i)`. */
function line(ax, ay, bx, by, visit) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
  for (let i = 0; i <= n; i++)
    visit(Math.round(ax + ((bx - ax) * i) / n), Math.round(ay + ((by - ay) * i) / n), i);
}

// Height on the body (share of its half height, down is +), width, and which way it leans.
const LOOPS = [
  { y: -0.14, w: 1, lean: 0.2, spin: 0 },
  { y: 0.36, w: 0.92, lean: -0.16, spin: 0.45 },
];

/**
 * The binding round a body, about the body's centre as drawn (already lifted).
 * box: `half` its half height and `wide` its half width in px, `ground` how far below the
 *   centre its feet stood before the lift
 * ms: since it was caught (drives the glint that runs along the gold)
 * loose: 0 tight .. 1 wide open (being thrown on, or coming off)
 * burning: the whole binding at its brightest
 * Returns `{ back, front }` runs; back lies under the sprite, front over it.
 */
export function bindingRuns({ half, wide, ground }, ms, options = {}) {
  const { loose = 0, burning = false, still = false } = options;
  const back = new Pixels();
  const front = new Pixels();
  const run = still ? 0.12 : (ms % GLINT_MS) / GLINT_MS;
  // Tethers first: the loops cross over them.
  if (loose < 0.5)
    for (const side of [-1, 1])
      line(side * wide * 0.72, half * 0.44, side * (wide + 5), ground + 1, (x, y, i) =>
        front.set(x, y, burning ? LIGHT : i % 4 === 0 ? DEEP : GOLD),
      );
  for (const loop of LOOPS) {
    const rx = wide * loop.w * (1 + loose * 0.7);
    const ry = Math.max(2, rx * 0.22);
    const cy = loop.y * half * (1 + loose * 0.25);
    const steps = Math.ceil(rx * 7);
    const glint = (run + loop.spin) % 1;
    for (let i = 0; i < steps; i++) {
      const share = i / steps;
      const a = share * Math.PI * 2;
      const x = Math.round(Math.cos(a) * rx);
      const y = Math.round(cy + Math.sin(a) * ry + Math.cos(a) * rx * loop.lean);
      const isFront = share < 0.5;
      const away = Math.abs(((share - glint + 1.5) % 1) - 0.5);
      let shade = isFront ? GOLD : DEEP;
      if (isFront && share > 0.12 && share < 0.3) shade = LIGHT;
      if (away < 0.025) shade = GLINT;
      else if (away < 0.06) shade = LIGHT;
      if (burning) shade = isFront ? GLINT : LIGHT;
      (isFront ? front : back).set(x, y, shade);
    }
  }
  return { back: back.runs(BELOW), front: front.runs(BELOW) };
}

/**
 * A strand from `from` to `to` (whole pixels as given).
 * reach: 0..1 how much of it is out of her hand · taut: 0 loose .. 1 straight
 * gone: 0..1 how much is drawn off, from her hand on · fall: px it has dropped (a miss)
 * bow: -1..1 which way a loose strand swings
 */
export function strandRuns(from, to, options = {}) {
  const { reach = 1, taut = 0, gone = 0, fall = 0, bow = 1 } = options;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1 || reach <= gone) return [];
  const slack = (1 - taut) * Math.min(22, 7 + length * 0.16);
  // Bowed off its own line, and always a little up: thrown, not dragged.
  const cx = (from.x + to.x) / 2 + (-dy / length) * slack * bow;
  const cy = (from.y + to.y) / 2 + (dx / length) * slack * bow - slack * 0.7;
  const at = (u) => ({
    x: (1 - u) ** 2 * from.x + 2 * u * (1 - u) * cx + u * u * to.x,
    y: (1 - u) ** 2 * from.y + 2 * u * (1 - u) * cy + u * u * to.y + fall * Math.sin(Math.PI * u),
  });
  const pixels = new Pixels();
  const steps = Math.ceil((length + slack * 2) * 1.5);
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    if (u < gone || u > reach) continue;
    const p = at(u);
    const head = reach < 1 && reach - u < 0.12;
    const shade = head ? GLINT : taut > 0.9 ? (i % 9 < 5 ? LIGHT : GOLD) : i % 9 < 2 ? LIGHT : GOLD;
    pixels.set(Math.round(p.x), Math.round(p.y), shade);
  }
  return pixels.runs(ROUND);
}
